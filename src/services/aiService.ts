import { AI_MODELS } from '../data/mockData';
import type {
  AIModelId,
  AIModelOption,
  ChatMessage,
  FileOperationProposal,
  PendingChangeSet,
  Project,
} from '../types';
import { authorizedFetch } from './authClientService';
import { detectLanguage } from './fileService';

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

export function parseChangeSetFromResponse(rawText: string): {
  displayContent: string;
  pendingChanges?: PendingChangeSet;
} {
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

    const operations: FileOperationProposal[] = (parsed.operations ?? [])
      .filter((op) => op && typeof op.path === 'string' && op.path.trim().length > 0)
      .map((op) => ({
        action: op.action === 'delete' ? 'delete' : 'upsert',
        path: op.path!.trim().replace(/^\/+/, ''),
        language: detectLanguage(op.path!.trim()),
        content: typeof op.content === 'string' ? op.content : '',
      }));

    if (operations.length === 0) {
      return { displayContent };
    }

    return {
      displayContent: displayContent || parsed.summary || 'Generated file modifications.',
      pendingChanges: {
        mode: parsed.mode === 'create' ? 'create' : 'edit',
        summary: parsed.summary || `${operations.length} file change(s) ready`,
        operations,
        status: 'pending',
      },
    };
  } catch {
    return { displayContent: rawText.trim() };
  }
}

export function extractStreamingPreviewText(rawAccumulated: string): {
  visibleText: string;
  isWritingFiles: boolean;
} {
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
  mode: 'scaffold' | 'edit';
  history: ChatMessage[];
  signal: AbortSignal;
  onChunk: (visibleText: string, isWritingFiles: boolean) => void;
}

export interface StreamWorkspacePromptResult {
  rawText: string;
  displayContent: string;
  pendingChanges?: PendingChangeSet;
  userMessageId?: string;
  assistantMessageId?: string;
  error?: {
    message: string;
    code?: string;
    envVar?: string;
  };
}

export async function streamWorkspacePrompt(
  params: StreamWorkspacePromptParams
): Promise<StreamWorkspacePromptResult> {
  const response = await authorizedFetch('/api/ai/chat', {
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
    };
    return {
      rawText: '',
      displayContent: '',
      error: {
        message: errPayload.error || `Server error (${response.status})`,
        code: errPayload.code,
        envVar: errPayload.envVar,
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
          userMessageId?: string;
          assistantMessageId?: string;
        };

        if (currentEvent === 'chunk' && parsed.delta) {
          rawText += parsed.delta;
          const preview = extractStreamingPreviewText(rawText);
          params.onChunk(preview.visibleText, preview.isWritingFiles);
        } else if (currentEvent === 'done') {
          if (parsed.userMessageId) capturedUserMsgId = parsed.userMessageId;
          if (parsed.assistantMessageId) capturedAsstMsgId = parsed.assistantMessageId;
        } else if (currentEvent === 'error') {
          if (parsed.userMessageId) capturedUserMsgId = parsed.userMessageId;
          if (parsed.assistantMessageId) capturedAsstMsgId = parsed.assistantMessageId;
          return {
            rawText,
            displayContent: rawText.trim(),
            userMessageId: capturedUserMsgId,
            assistantMessageId: capturedAsstMsgId,
            error: {
              message: parsed.message || 'AI request failed.',
              code: parsed.code,
              envVar: parsed.envVar,
            },
          };
        }
      } catch {
        // Ignore partial SSE lines
      }
    }
  }

  const finalParsed = parseChangeSetFromResponse(rawText);
  return {
    rawText,
    displayContent: finalParsed.displayContent,
    pendingChanges: finalParsed.pendingChanges,
    userMessageId: capturedUserMsgId,
    assistantMessageId: capturedAsstMsgId,
  };
}
