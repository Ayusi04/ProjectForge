import { AI_MODELS } from '../data/mockData';
import type {
  AiHistoryEntryDto,
  AIMode,
  AIModelId,
  AIModelOption,
  ChatAttachment,
  ChatMessage,
  ChatMessageUsage,
  ComposerAttachment,
  FileOperationProposal,
  PendingChangeSet,
  Project,
} from '../types';
import { authorizedFetch } from './authClientService';
import { detectLanguage, validateFileOperations } from './fileService';
import { fetchAiHistoryApi } from './platformApiService';

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isServerUuid(value?: string | null): boolean {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

export const ATTACHMENT_LIMITS = {
  maxCount: 5,
  maxBytesPerFile: 64 * 1024, // 64 KB — matches server MAX_AI_ATTACHMENT_RAW_CHARS (65,536)
  maxCharsPerFile: 65_536,
} as const;

const ALLOWED_TEXT_ATTACHMENT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.txt',
  '.sql',
  '.css',
  '.scss',
  '.html',
  '.yml',
  '.yaml',
  '.toml',
  '.xml',
  '.csv',
  '.graphql',
  '.prisma',
  '.env.example',
]);

const BLOCKED_SECRET_PATTERNS = [
  /^\.env$/i,
  /^\.env\.(?!example$)/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(?:[._-].*)?$/i,
  /^(secrets?|credentials?)\..+$/i,
];

const BLOCKED_BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.7z',
  '.rar',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.wasm',
  '.mp3',
  '.mp4',
  '.wav',
  '.mov',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
]);

export function classifyAttachmentKind(fileName: string): ChatAttachment['kind'] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.sql') || lower.endsWith('.prisma') || lower.endsWith('.graphql')) {
    return 'schema';
  }
  if (
    lower.endsWith('.ts') ||
    lower.endsWith('.tsx') ||
    lower.endsWith('.js') ||
    lower.endsWith('.jsx') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.cjs') ||
    lower.endsWith('.css') ||
    lower.endsWith('.scss') ||
    lower.endsWith('.html')
  ) {
    return 'code';
  }
  if (lower.endsWith('.md') || lower.endsWith('.txt')) {
    return 'text';
  }
  return 'spec';
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(1, bytes)} B`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function validateAttachmentCandidate(params: {
  name: string;
  size: number;
  mimeType?: string;
}): { ok: true } | { ok: false; reason: string } {
  const baseName = params.name.replace(/\\/g, '/').split('/').pop()?.trim() || '';
  if (!baseName) {
    return { ok: false, reason: 'Attachment must have a valid filename.' };
  }

  for (const pattern of BLOCKED_SECRET_PATTERNS) {
    if (pattern.test(baseName)) {
      return {
        ok: false,
        reason: `"${baseName}" was blocked because environment and secret files cannot be attached.`,
      };
    }
  }

  const lower = baseName.toLowerCase();
  const mime = (params.mimeType || '').toLowerCase();

  if (
    mime.startsWith('image/') ||
    mime.startsWith('audio/') ||
    mime.startsWith('video/') ||
    mime === 'application/pdf' ||
    mime === 'application/zip' ||
    mime === 'application/octet-stream'
  ) {
    return {
      ok: false,
      reason: `"${baseName}" is a binary file. Only text, code, schema, and specification files are supported.`,
    };
  }

  for (const binExt of BLOCKED_BINARY_EXTENSIONS) {
    if (lower.endsWith(binExt)) {
      return {
        ok: false,
        reason: `"${baseName}" is a binary file. Only text, code, schema, and specification files are supported.`,
      };
    }
  }

  let hasAllowedExt = false;
  for (const ext of ALLOWED_TEXT_ATTACHMENT_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      hasAllowedExt = true;
      break;
    }
  }

  const hasAllowedMime =
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/sql' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript';

  if (!hasAllowedExt && !hasAllowedMime) {
    return {
      ok: false,
      reason: `"${baseName}" is not a supported text or code file format.`,
    };
  }

  if (params.size > ATTACHMENT_LIMITS.maxBytesPerFile) {
    return {
      ok: false,
      reason: `"${baseName}" exceeds the ${Math.round(ATTACHMENT_LIMITS.maxBytesPerFile / 1024)} KB per-file attachment limit.`,
    };
  }

  return { ok: true };
}

export interface AttachmentFileLike {
  name: string;
  size: number;
  type?: string;
  text: () => Promise<string>;
}

export async function prepareAttachmentsForComposer(
  incomingFiles: AttachmentFileLike[],
  existingAttachments: ComposerAttachment[]
): Promise<{
  accepted: ComposerAttachment[];
  rejectedReasons: string[];
}> {
  const accepted: ComposerAttachment[] = [];
  const rejectedReasons: string[] = [];
  let remainingSlots = Math.max(0, ATTACHMENT_LIMITS.maxCount - existingAttachments.length);

  for (const file of incomingFiles) {
    if (remainingSlots <= 0) {
      rejectedReasons.push(
        `Maximum of ${ATTACHMENT_LIMITS.maxCount} attachments per message reached ("${file.name}" skipped).`
      );
      continue;
    }

    const check = validateAttachmentCandidate({
      name: file.name,
      size: file.size,
      mimeType: file.type,
    });
    if (!check.ok) {
      rejectedReasons.push(check.reason);
      continue;
    }

    let content: string;
    try {
      content = await file.text();
    } catch {
      rejectedReasons.push(`Could not read "${file.name}".`);
      continue;
    }

    if (content.includes('\u0000')) {
      rejectedReasons.push(`"${file.name}" contains binary bytes and cannot be attached.`);
      continue;
    }

    if (content.length > ATTACHMENT_LIMITS.maxCharsPerFile) {
      rejectedReasons.push(
        `"${file.name}" exceeds the ${ATTACHMENT_LIMITS.maxCharsPerFile.toLocaleString()}-character limit.`
      );
      continue;
    }

    const cleanName = file.name.replace(/\\/g, '/').split('/').pop()?.trim() || file.name;
    accepted.push({
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      sizeLabel: formatAttachmentSize(file.size || content.length),
      kind: classifyAttachmentKind(cleanName),
      mimeType: file.type || undefined,
      content,
    });
    remainingSlots -= 1;
  }

  return { accepted, rejectedReasons };
}

export function stripAttachmentContent(attachments: Array<ChatAttachment | ComposerAttachment>): ChatAttachment[] {
  return attachments.map((att) => ({
    id: att.id,
    name: att.name,
    sizeLabel: att.sizeLabel,
    kind: att.kind,
    ...(att.mimeType ? { mimeType: att.mimeType } : {}),
    ...(att.truncated !== undefined ? { truncated: att.truncated } : {}),
    ...(att.omittedReason ? { omittedReason: att.omittedReason } : {}),
  }));
}

export function resolveWorkspaceModel(
  preferredModelId: AIModelId | undefined | null,
  models: AIModelOption[],
  options?: { preserveExplicitUnconfigured?: boolean }
): {
  modelId: AIModelId;
  fellBackFrom?: AIModelId;
} {
  const catalog = models.length > 0 ? models : AI_MODELS;
  const fallbackModel =
    catalog.find((m) => m.isDefault && m.configured) ??
    catalog.find((m) => m.configured) ??
    catalog.find((m) => m.isDefault) ??
    catalog[0];
  const fallbackId: AIModelId = fallbackModel?.id ?? 'gemini-4-hydrogen';

  if (!preferredModelId) {
    return { modelId: fallbackId };
  }

  const matched = catalog.find((m) => m.id === preferredModelId);
  if (!matched) {
    return { modelId: fallbackId, fellBackFrom: preferredModelId };
  }

  if (!matched.configured && matched.optional && !options?.preserveExplicitUnconfigured) {
    return { modelId: fallbackId, fellBackFrom: preferredModelId };
  }

  return { modelId: matched.id };
}

export function reconcileAiTurnMessages(
  messages: ChatMessage[],
  params: {
    tempUserId?: string;
    tempAssistantId: string;
    serverUserId?: string;
    serverAssistantId?: string;
    assistantPatch: Partial<ChatMessage>;
  }
): ChatMessage[] {
  const nextUserId = params.serverUserId?.trim() || undefined;
  const nextAssistantId = params.serverAssistantId?.trim() || undefined;

  const updated = messages.map((msg) => {
    if (params.tempUserId && msg.id === params.tempUserId) {
      return {
        ...msg,
        id: nextUserId ?? msg.id,
        attachments: msg.attachments ? stripAttachmentContent(msg.attachments) : undefined,
      };
    }
    if (msg.id === params.tempAssistantId) {
      return {
        ...msg,
        ...params.assistantPatch,
        id: nextAssistantId ?? msg.id,
      };
    }
    return msg;
  });

  // Deduplicate by ID while preserving chronological order (keep the latest reconciled copy)
  const seen = new Set<string>();
  const deduped: ChatMessage[] = [];
  for (let i = updated.length - 1; i >= 0; i--) {
    const item = updated[i]!;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    deduped.push(item);
  }
  deduped.reverse();
  return deduped;
}

const STREAMING_SYNTHESIS_SUFFIX = 'Synthesizing structured file changes...';

function cleanPartialLocalContent(content?: string): string {
  if (!content) return '';
  const trimmed = content.trim();
  if (!trimmed || trimmed === 'Generation stopped.') return '';
  if (trimmed.endsWith(STREAMING_SYNTHESIS_SUFFIX)) {
    return trimmed.slice(0, trimmed.length - STREAMING_SYNTHESIS_SUFFIX.length).trim();
  }
  return trimmed;
}

export function mapAiHistoryEntryToChatMessage(entry: AiHistoryEntryDto): ChatMessage {
  const isAborted = Boolean(
    entry.aborted || entry.status === 'aborted' || entry.errorCode === 'STREAM_ABORTED'
  );
  const inputTokens = typeof entry.tokensInput === 'number' ? entry.tokensInput : undefined;
  const outputTokens = typeof entry.tokensOutput === 'number' ? entry.tokensOutput : undefined;
  const creditsUsed = typeof entry.creditsUsed === 'number' ? entry.creditsUsed : undefined;
  const hasUsage =
    (typeof inputTokens === 'number' && inputTokens > 0) ||
    (typeof outputTokens === 'number' && outputTokens > 0) ||
    (typeof creditsUsed === 'number' && creditsUsed > 0);

  return {
    id: entry.id,
    role: entry.role,
    content: entry.content,
    timestamp: entry.timestamp,
    providerId: entry.providerId || undefined,
    modelId: (entry.modelId || undefined) as AIModelId | undefined,
    changedFiles:
      Array.isArray(entry.changedFiles) && entry.changedFiles.length > 0
        ? entry.changedFiles
        : undefined,
    attachments:
      Array.isArray(entry.attachments) && entry.attachments.length > 0
        ? stripAttachmentContent(entry.attachments)
        : undefined,
    isStreaming: false,
    aborted: isAborted ? true : undefined,
    status: entry.status,
    error: isAborted ? undefined : entry.errorMessage || undefined,
    errorCode: entry.errorCode || undefined,
    tokensInput: inputTokens,
    tokensOutput: outputTokens,
    creditsUsed,
    usage: hasUsage
      ? {
          inputTokens: inputTokens ?? 0,
          outputTokens: outputTokens ?? 0,
          totalTokens: (inputTokens ?? 0) + (outputTokens ?? 0),
          creditsUsed: creditsUsed ?? 0,
          source: 'provider',
        }
      : undefined,
    pendingChanges: entry.pendingChanges ?? undefined,
  };
}

export interface ReconcileAbortedTurnResult {
  matched: boolean;
  serverUserId?: string;
  serverAssistantId?: string;
  messages: ChatMessage[];
}

export function reconcileAbortedTurnWithServerHistory(
  localMessages: ChatMessage[],
  serverHistory: AiHistoryEntryDto[],
  params: {
    projectId: string;
    tempUserId: string;
    tempAssistantId: string;
    promptContent: string;
    knownServerIds: Iterable<string>;
  }
): ReconcileAbortedTurnResult {
  if (!Array.isArray(serverHistory) || serverHistory.length === 0) {
    return { matched: false, messages: localMessages };
  }

  // Strict project isolation: never reconcile entries belonging to a different project
  const hasForeignEntry = serverHistory.some(
    (entry) => Boolean(entry.projectId) && entry.projectId !== params.projectId
  );
  if (hasForeignEntry) {
    return { matched: false, messages: localMessages };
  }

  const hasTempTurn = localMessages.some(
    (m) => m.id === params.tempUserId || m.id === params.tempAssistantId
  );
  if (!hasTempTurn) {
    return { matched: false, messages: localMessages };
  }

  const knownSet = new Set(params.knownServerIds);
  const newServerEntries = serverHistory.filter(
    (entry) => isServerUuid(entry.id) && !knownSet.has(entry.id)
  );
  if (newServerEntries.length === 0) {
    return { matched: false, messages: localMessages };
  }

  const normalizedPrompt = params.promptContent.trim();
  let matchedUser: AiHistoryEntryDto | undefined;
  let matchedAssistant: AiHistoryEntryDto | undefined;

  // Primary match: latest unseen user entry matching the aborted prompt + its following assistant entry
  for (let i = newServerEntries.length - 1; i >= 0; i--) {
    const entry = newServerEntries[i]!;
    if (entry.role === 'user' && entry.content.trim() === normalizedPrompt) {
      matchedUser = entry;
      const nextEntry = newServerEntries[i + 1];
      if (nextEntry && nextEntry.role === 'assistant') {
        matchedAssistant = nextEntry;
      }
      break;
    }
  }

  // Fallback match: trailing unseen [user, aborted-assistant] pair in case whitespace differed
  if (!matchedUser && newServerEntries.length >= 2) {
    const last = newServerEntries[newServerEntries.length - 1]!;
    const prev = newServerEntries[newServerEntries.length - 2]!;
    const lastIsAborted = Boolean(
      last.aborted || last.status === 'aborted' || last.errorCode === 'STREAM_ABORTED'
    );
    if (prev.role === 'user' && last.role === 'assistant' && lastIsAborted) {
      matchedUser = prev;
      matchedAssistant = last;
    }
  }

  if (!matchedUser && !matchedAssistant) {
    return { matched: false, messages: localMessages };
  }

  const localAssistant = localMessages.find((m) => m.id === params.tempAssistantId);
  const localPartial = cleanPartialLocalContent(localAssistant?.content);
  const serverPartial = matchedAssistant?.content?.trim() ?? '';
  const preservedContent =
    serverPartial.length >= localPartial.length && serverPartial.length > 0
      ? serverPartial
      : localPartial || serverPartial || 'Generation stopped.';

  const mappedAssistant = matchedAssistant
    ? mapAiHistoryEntryToChatMessage(matchedAssistant)
    : undefined;

  const reconciled = reconcileAiTurnMessages(localMessages, {
    tempUserId: params.tempUserId,
    tempAssistantId: params.tempAssistantId,
    serverUserId: matchedUser?.id,
    serverAssistantId: matchedAssistant?.id,
    assistantPatch: {
      isStreaming: false,
      aborted: true,
      status: mappedAssistant?.status ?? 'completed',
      error: undefined,
      errorCode: mappedAssistant?.errorCode || 'STREAM_ABORTED',
      content: preservedContent,
      pendingChanges: undefined,
      ...(mappedAssistant?.providerId ? { providerId: mappedAssistant.providerId } : {}),
      ...(mappedAssistant?.modelId ? { modelId: mappedAssistant.modelId } : {}),
      ...(mappedAssistant?.tokensInput !== undefined
        ? { tokensInput: mappedAssistant.tokensInput }
        : {}),
      ...(mappedAssistant?.tokensOutput !== undefined
        ? { tokensOutput: mappedAssistant.tokensOutput }
        : {}),
      ...(mappedAssistant?.creditsUsed !== undefined
        ? { creditsUsed: mappedAssistant.creditsUsed }
        : {}),
      ...(mappedAssistant?.usage ? { usage: mappedAssistant.usage } : {}),
    },
  });

  return {
    matched: true,
    serverUserId: matchedUser?.id,
    serverAssistantId: matchedAssistant?.id,
    messages: reconciled,
  };
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal.aborted);
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(!signal.aborted);
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export interface ExecuteAbortedTurnReconciliationParams {
  projectId: string;
  tempUserId: string;
  tempAssistantId: string;
  promptContent: string;
  hadPartialOutput: boolean;
  knownServerIds: string[];
  signal: AbortSignal;
  isStillValid: () => boolean;
  getCurrentMessages: () => ChatMessage[] | null;
  applyMessages: (messages: ChatMessage[]) => void;
  fetchHistory?: (
    projectId: string,
    options?: { signal?: AbortSignal }
  ) => Promise<AiHistoryEntryDto[]>;
  retryDelayMs?: number;
  maxAttempts?: number;
}

export interface ExecuteAbortedTurnReconciliationResult {
  reconciled: boolean;
  serverUserId?: string;
  serverAssistantId?: string;
}

export async function executeAbortedTurnReconciliation(
  params: ExecuteAbortedTurnReconciliationParams
): Promise<ExecuteAbortedTurnReconciliationResult> {
  if (!isServerUuid(params.projectId) || params.signal.aborted || !params.isStillValid()) {
    return { reconciled: false };
  }

  const fetchHistory =
    params.fetchHistory ??
    ((pid: string, opts?: { signal?: AbortSignal }) => fetchAiHistoryApi(pid, opts));
  const maxAttempts = Math.max(1, Math.min(2, params.maxAttempts ?? (params.hadPartialOutput ? 2 : 1)));
  const retryDelayMs = params.retryDelayMs ?? 250;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      const canContinue = await waitAbortable(retryDelayMs, params.signal);
      if (!canContinue || !params.isStillValid()) {
        return { reconciled: false };
      }
    }

    if (params.signal.aborted || !params.isStillValid()) {
      return { reconciled: false };
    }

    let serverHistory: AiHistoryEntryDto[];
    try {
      serverHistory = await fetchHistory(params.projectId, { signal: params.signal });
    } catch {
      // Gracefully preserve local messages on network/API/abort failure
      return { reconciled: false };
    }

    if (params.signal.aborted || !params.isStillValid()) {
      return { reconciled: false };
    }

    const currentMessages = params.getCurrentMessages();
    if (!currentMessages) {
      return { reconciled: false };
    }

    const result = reconcileAbortedTurnWithServerHistory(currentMessages, serverHistory, {
      projectId: params.projectId,
      tempUserId: params.tempUserId,
      tempAssistantId: params.tempAssistantId,
      promptContent: params.promptContent,
      knownServerIds: params.knownServerIds,
    });

    if (result.matched) {
      if (params.signal.aborted || !params.isStillValid()) {
        return { reconciled: false };
      }
      params.applyMessages(result.messages);
      return {
        reconciled: true,
        serverUserId: result.serverUserId,
        serverAssistantId: result.serverAssistantId,
      };
    }
  }

  return { reconciled: false };
}

export async function fetchAIProviders(): Promise<AIModelOption[]> {
  try {
    const res = await authorizedFetch('/api/ai/providers');
    if (!res.ok) return AI_MODELS;
    const data = (await res.json()) as { providers?: AIModelOption[] };
    return Array.isArray(data.providers) && data.providers.length > 0 ? data.providers : AI_MODELS;
  } catch {
    return AI_MODELS;
  }
}

export function parseChangeSetFromResponse(
  rawText: string,
  mode: AIMode = 'edit'
): {
  displayContent: string;
  pendingChanges?: PendingChangeSet;
  rejectedOperationPaths?: string[];
} {
  if (mode === 'ask') {
    return { displayContent: rawText.trim() };
  }

  const fenceRegex = /```projectforge-changes\s*\n([\s\S]*?)```/i;
  const match = rawText.match(fenceRegex);

  if (!match) {
    return { displayContent: rawText.trim() };
  }

  const displayContent = rawText.replace(fenceRegex, '').trim();
  try {
    const parsed = JSON.parse(match[1].trim()) as {
      mode?: 'create' | 'edit';
      summary?: string;
      operations?: Array<{
        action?: 'upsert' | 'delete';
        path?: string;
        language?: string;
        content?: string;
      }>;
    };

    const rawOps: FileOperationProposal[] = (parsed.operations ?? [])
      .filter((op) => op && typeof op.path === 'string' && op.path.trim().length > 0)
      .map((op) => ({
        action: op.action === 'delete' ? 'delete' : 'upsert',
        path: op.path!.trim(),
        language: detectLanguage(op.path!.trim()),
        content: typeof op.content === 'string' ? op.content : '',
      }));

    const { validOperations, rejectedPaths } = validateFileOperations(rawOps);

    if (validOperations.length === 0) {
      return {
        displayContent: displayContent || rawText.trim(),
        ...(rejectedPaths.length > 0 ? { rejectedOperationPaths: rejectedPaths } : {}),
      };
    }

    return {
      displayContent: displayContent || parsed.summary || 'Generated file modifications.',
      pendingChanges: {
        mode: parsed.mode === 'create' ? 'create' : 'edit',
        summary: parsed.summary || `${validOperations.length} file change(s) ready`,
        operations: validOperations,
        status: 'pending',
      },
      ...(rejectedPaths.length > 0 ? { rejectedOperationPaths: rejectedPaths } : {}),
    };
  } catch {
    return { displayContent: rawText.trim() };
  }
}

export function extractStreamingPreviewText(
  rawAccumulated: string,
  mode: AIMode = 'edit'
): {
  visibleText: string;
  isWritingFiles: boolean;
} {
  if (mode === 'ask') {
    return { visibleText: rawAccumulated, isWritingFiles: false };
  }
  const idx = rawAccumulated.indexOf('```projectforge-changes');
  if (idx === -1) {
    return { visibleText: rawAccumulated, isWritingFiles: false };
  }
  return {
    visibleText: rawAccumulated.slice(0, idx).trim(),
    isWritingFiles: true,
  };
}

export interface StreamWorkspacePromptParams {
  project: Project;
  prompt: string;
  modelId: AIModelId;
  mode: AIMode;
  activeFilePath?: string | null;
  attachments?: ComposerAttachment[];
  history: ChatMessage[];
  signal: AbortSignal;
  onChunk: (visibleText: string, isWritingFiles: boolean) => void;
  fetcher?: typeof authorizedFetch;
}

export interface StreamWorkspacePromptResult {
  rawText: string;
  displayContent: string;
  mode: AIMode;
  aborted?: boolean;
  pendingChanges?: PendingChangeSet;
  rejectedOperationPaths?: string[];
  userMessageId?: string;
  assistantMessageId?: string;
  usage?: ChatMessageUsage;
  error?: {
    message: string;
    code?: string;
    envVar?: string;
    retryable?: boolean;
    retryAfterSeconds?: number;
    status?: number;
  };
}

export async function streamWorkspacePrompt(
  params: StreamWorkspacePromptParams
): Promise<StreamWorkspacePromptResult> {
  const fetchFn = params.fetcher ?? authorizedFetch;
  const payloadAttachments = (params.attachments ?? [])
    .slice(0, ATTACHMENT_LIMITS.maxCount)
    .map((att) => ({
      name: att.name,
      kind: att.kind,
      mimeType: att.mimeType,
      sizeLabel: att.sizeLabel,
      content: att.content,
    }));

  const response = await fetchFn('/api/ai/chat', {
    method: 'POST',
    signal: params.signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId: params.project.id,
      modelId: params.modelId,
      prompt: params.prompt,
      mode: params.mode,
      projectName: params.project.name,
      framework: params.project.framework,
      ...(params.activeFilePath ? { activeFilePath: params.activeFilePath } : {}),
      ...(payloadAttachments.length > 0 ? { attachments: payloadAttachments } : {}),
      files: params.project.files.map((f) => ({
        path: f.path,
        language: f.language,
        content: f.content,
      })),
      history: params.history
        .filter((m) => !m.error && !m.isStreaming)
        .map((m) => ({ role: m.role, content: m.content })),
    }),
  });

  if (!response.ok || !response.body) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      envVar?: string;
      retryAfterSeconds?: number;
    };
    const retryAfterHeader = response.headers.get('Retry-After');
    const retryAfterSeconds =
      typeof errPayload.retryAfterSeconds === 'number'
        ? errPayload.retryAfterSeconds
        : retryAfterHeader && Number.isFinite(Number(retryAfterHeader))
          ? Number(retryAfterHeader)
          : undefined;

    const retryable =
      response.status === 429 || response.status >= 500 && errPayload.code !== 'MISSING_API_KEY' && errPayload.code !== 'PROVIDER_NOT_CONFIGURED';

    return {
      rawText: '',
      displayContent: '',
      mode: params.mode,
      error: {
        message: errPayload.error || `Server error (${response.status})`,
        code: errPayload.code,
        envVar: errPayload.envVar,
        retryable,
        retryAfterSeconds,
        status: response.status,
      },
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = '';
  let rawText = '';
  let currentEvent = 'message';
  let capturedUserMsgId: string | undefined;
  let capturedAsstMsgId: string | undefined;
  let capturedAborted = false;
  let capturedUsage: ChatMessageUsage | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sseBuffer += decoder.decode(value, { stream: true });

    const lines = sseBuffer.split('\n');
    sseBuffer = lines.pop() ?? '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith('data:')) continue;

      const dataStr = line.slice(5).trim();
      if (!dataStr) continue;

      try {
        const parsed = JSON.parse(dataStr) as {
          delta?: string;
          message?: string;
          code?: string;
          envVar?: string;
          retryable?: boolean;
          aborted?: boolean;
          usage?: ChatMessageUsage;
          userMessageId?: string;
          assistantMessageId?: string;
        };

        if (currentEvent === 'chunk' && parsed.delta) {
          rawText += parsed.delta;
          const preview = extractStreamingPreviewText(rawText, params.mode);
          params.onChunk(preview.visibleText, preview.isWritingFiles);
        } else if (currentEvent === 'done') {
          if (parsed.userMessageId) capturedUserMsgId = parsed.userMessageId;
          if (parsed.assistantMessageId) capturedAsstMsgId = parsed.assistantMessageId;
          if (parsed.aborted) capturedAborted = true;
          if (parsed.usage) capturedUsage = parsed.usage;
        } else if (currentEvent === 'error') {
          if (parsed.userMessageId) capturedUserMsgId = parsed.userMessageId;
          if (parsed.assistantMessageId) capturedAsstMsgId = parsed.assistantMessageId;
          return {
            rawText,
            displayContent: rawText.trim(),
            mode: params.mode,
            userMessageId: capturedUserMsgId,
            assistantMessageId: capturedAsstMsgId,
            error: {
              message: parsed.message || 'AI request failed.',
              code: parsed.code,
              envVar: parsed.envVar,
              retryable: parsed.retryable ?? true,
            },
          };
        }
      } catch {
        // Ignore partial SSE lines
      }
    }
  }

  const finalParsed =
    capturedAborted || params.mode === 'ask'
      ? { displayContent: rawText.trim(), pendingChanges: undefined, rejectedOperationPaths: undefined }
      : parseChangeSetFromResponse(rawText, params.mode);

  return {
    rawText,
    displayContent: finalParsed.displayContent,
    mode: params.mode,
    aborted: capturedAborted,
    pendingChanges: finalParsed.pendingChanges,
    rejectedOperationPaths: finalParsed.rejectedOperationPaths,
    userMessageId: capturedUserMsgId,
    assistantMessageId: capturedAsstMsgId,
    usage: capturedUsage,
  };
}
