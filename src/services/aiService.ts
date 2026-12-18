import { AI_MODELS } from '../data/mockData';
import type {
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
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /^(secrets?|credentials?)\.(json|ya?ml|toml|txt|env)$/i,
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
