import { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Loader2,
  MonitorPlay,
  PanelRightClose,
  Plus,
  Rocket,
  Sparkles,
} from 'lucide-react';
import {
  isServerUuid,
  streamWorkspacePrompt,
  stripAttachmentContent,
} from '../../services/aiService';
import { formatTimestampNow } from '../../services/fileService';
import type {
  AIMode,
  AIModelId,
  AIModelOption,
  AppRoute,
  ChatAttachment,
  ChatMessage,
  ComposerAttachment,
  PendingChangeSet,
  Project,
} from '../../types';
import { LeftAIPanel } from './LeftAIPanel';

interface StudioRightAIPanelProps {
  project: Project | null;
  projectLoading?: boolean;
  projects: Project[];
  models: AIModelOption[];
  selectedModel: AIModelId;
  onSelectModel: (modelId: AIModelId) => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  onNavigate: (route: AppRoute) => void;
  onCollapse: () => void;
  onAppendMessage: (
    projectId: string,
    message: ChatMessage,
    options?: { syncToServer?: boolean }
  ) => void;
  onUpdateMessage: (
    projectId: string,
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => void;
  onReconcileAiTurn: (
    projectId: string,
    params: {
      tempUserId?: string;
      tempAssistantId: string;
      serverUserId?: string;
      serverAssistantId?: string;
      assistantPatch: Partial<ChatMessage>;
    }
  ) => void;
  onReconcileAbortedTurn?: (
    projectId: string,
    params: {
      tempUserId: string;
      tempAssistantId: string;
      promptContent: string;
      hadPartialOutput: boolean;
      knownServerIds: string[];
    }
  ) => Promise<{ reconciled: boolean; serverUserId?: string; serverAssistantId?: string }>;
  onCancelAbortedReconciliation?: (projectId?: string) => void;
  onRemoveMessagesFrom: (
    projectId: string,
    messageId: string
  ) => Promise<{ ok: boolean; deletedCount?: number; error?: string }>;
  onClearMessages: (
    projectId: string
  ) => Promise<{ ok: boolean; deletedCount?: number; error?: string }>;
  onApplyChanges: (
    projectId: string,
    messageId: string,
    pendingChangesOverride?: PendingChangeSet
  ) => Promise<{ ok: boolean; changedPaths?: string[]; error?: string }>;
  onRejectChanges: (
    projectId: string,
    messageId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onHydrateProject?: (projectId: string) => void;
}

export function StudioRightAIPanel({
  project,
  projectLoading = false,
  projects,
  models,
  selectedModel,
  onSelectModel,
  onSelectProject,
  onCreateProject,
  onNavigate,
  onCollapse,
  onAppendMessage,
  onUpdateMessage,
  onReconcileAiTurn,
  onReconcileAbortedTurn,
  onCancelAbortedReconciliation,
  onRemoveMessagesFrom,
  onClearMessages,
  onApplyChanges,
  onRejectChanges,
  onHydrateProject,
}: StudioRightAIPanelProps) {
  const [aiMode, setAiMode] = useState<AIMode>('edit');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const streamSeqRef = useRef(0);
  const abortReasonRef = useRef<'user' | 'project-switch' | null>(null);
  const activeProjectIdRef = useRef(project?.id ?? '');
  activeProjectIdRef.current = project?.id ?? '';
  const attemptedHydrateProjectIdRef = useRef<string | null>(null);

  // Ensure the active project is hydrated with full messages/files when dock opens
  useEffect(() => {
    if (!project) {
      attemptedHydrateProjectIdRef.current = null;
      return;
    }
    if (project.hydrated) {
      attemptedHydrateProjectIdRef.current = null;
      return;
    }
    if (
      !projectLoading &&
      onHydrateProject &&
      attemptedHydrateProjectIdRef.current !== project.id
    ) {
      attemptedHydrateProjectIdRef.current = project.id;
      onHydrateProject(project.id);
    }
  }, [project, projectLoading, onHydrateProject]);

  // Cancel any in-flight stream cleanly on project switch
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortReasonRef.current = 'project-switch';
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setIsStreaming(false);
    };
  }, [project?.id]);

  const runPromptStream = async (
    promptText: string,
    attachments: ComposerAttachment[],
    historyOverride?: ChatMessage[],
    displayAttachmentsOverride?: ChatAttachment[]
  ) => {
    if (!project) return;
    const targetProjectId = project.id;
    const streamSeq = ++streamSeqRef.current;
    abortReasonRef.current = null;
    onCancelAbortedReconciliation?.(targetProjectId);
    setChatError(null);

    const sanitizedDisplayAttachments =
      displayAttachmentsOverride ??
      (attachments.length > 0 ? stripAttachmentContent(attachments) : undefined);

    const userMessage: ChatMessage = {
      id: `msg_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: promptText,
      timestamp: formatTimestampNow(),
      mode: aiMode,
      attachments: sanitizedDisplayAttachments,
    };

    const activeModelInfo = models.find((m) => m.id === selectedModel);
    const assistantId = `msg_a_${Date.now() + 1}_${Math.random().toString(36).slice(2, 6)}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      providerId: activeModelInfo?.provider,
      modelId: selectedModel,
      mode: aiMode,
      content: '',
      timestamp: formatTimestampNow(),
      isStreaming: true,
    };

    const baseHistory = historyOverride ?? project.messages;
    const knownServerIds = baseHistory
      .filter((m) => isServerUuid(m.id))
      .map((m) => m.id);
    onAppendMessage(targetProjectId, userMessage);
    onAppendMessage(targetProjectId, assistantPlaceholder);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);

    let receivedPartialOutput = false;

    try {
      const result = await streamWorkspacePrompt({
        project,
        prompt: promptText,
        modelId: selectedModel,
        mode: aiMode,
        activeFilePath: project.files[0]?.path ?? null,
        attachments,
        history: baseHistory,
        signal: controller.signal,
        onChunk: (visibleText, isWritingFiles) => {
          if (controller.signal.aborted || streamSeqRef.current !== streamSeq) return;
          if (visibleText.trim().length > 0) receivedPartialOutput = true;
          onUpdateMessage(targetProjectId, assistantId, (prev) => ({
            ...prev,
            content:
              isWritingFiles && aiMode !== 'ask'
                ? `${visibleText}\n\nSynthesizing structured file changes...`.trim()
                : visibleText,
          }));
        },
      });

      const finalAssistantId = result.assistantMessageId ?? assistantId;

      if (result.error) {
        const retryAfterSeconds = result.error.retryAfterSeconds;
        onReconcileAiTurn(targetProjectId, {
          tempUserId: userMessage.id,
          tempAssistantId: assistantId,
          serverUserId: result.userMessageId,
          serverAssistantId: result.assistantMessageId,
          assistantPatch: {
            isStreaming: false,
            providerId: activeModelInfo?.provider,
            mode: aiMode,
            content: result.displayContent || '',
            error: result.error.message,
            errorCode: result.error.code,
            envVarHint: result.error.envVar,
            retryable: result.error.retryable ?? false,
            retryAfterSeconds,
            rateLimitResetAt:
              typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0
                ? Date.now() + retryAfterSeconds * 1000
                : undefined,
          },
        });
      } else {
        const nextPendingChanges =
          aiMode === 'ask' || result.aborted ? undefined : result.pendingChanges;

        onReconcileAiTurn(targetProjectId, {
          tempUserId: userMessage.id,
          tempAssistantId: assistantId,
          serverUserId: result.userMessageId,
          serverAssistantId: result.assistantMessageId,
          assistantPatch: {
            isStreaming: false,
            providerId: activeModelInfo?.provider,
            mode: aiMode,
            aborted: Boolean(result.aborted),
            errorCode: result.aborted ? 'STREAM_ABORTED' : undefined,
            usage: result.usage,
            content:
              result.displayContent ||
              (result.aborted ? 'Generation stopped.' : 'Response completed.'),
            pendingChanges: nextPendingChanges,
          },
        });

        if (
          result.aborted &&
          (!result.userMessageId || !result.assistantMessageId) &&
          abortReasonRef.current !== 'project-switch' &&
          activeProjectIdRef.current === targetProjectId &&
          streamSeqRef.current === streamSeq
        ) {
          void onReconcileAbortedTurn?.(targetProjectId, {
            tempUserId: userMessage.id,
            tempAssistantId: assistantId,
            promptContent: promptText,
            hadPartialOutput: receivedPartialOutput || Boolean(result.displayContent?.trim()),
            knownServerIds,
          });
        }

        if (nextPendingChanges && aiMode === 'scaffold' && !result.aborted) {
          const applyRes = await onApplyChanges(
            targetProjectId,
            finalAssistantId,
            nextPendingChanges
          );
          if (!applyRes.ok) {
            setChatError(applyRes.error || 'Failed to auto-apply scaffold changes.');
          }
        }
      }
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError') ||
        controller.signal.aborted;
      onUpdateMessage(targetProjectId, assistantId, (prev) => ({
        ...prev,
        isStreaming: false,
        aborted: isAbort ? true : prev.aborted,
        errorCode: isAbort ? 'STREAM_ABORTED' : prev.errorCode,
        content: isAbort ? prev.content || 'Generation stopped.' : prev.content,
        error: isAbort
          ? undefined
          : err instanceof Error
            ? err.message
            : 'Failed to stream AI response.',
        retryable: !isAbort,
      }));

      if (
        isAbort &&
        abortReasonRef.current !== 'project-switch' &&
        activeProjectIdRef.current === targetProjectId &&
        streamSeqRef.current === streamSeq
      ) {
        void onReconcileAbortedTurn?.(targetProjectId, {
          tempUserId: userMessage.id,
          tempAssistantId: assistantId,
          promptContent: promptText,
          hadPartialOutput: receivedPartialOutput,
          knownServerIds,
        });
      }
    } finally {
      if (streamSeqRef.current === streamSeq) {
        abortControllerRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleRegenerateMessage = async (assistantMessageId: string) => {
    if (!project || isStreaming || isClearingHistory) return;
    const idx = project.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;

    let userMsgIndex = idx - 1;
    while (userMsgIndex >= 0 && project.messages[userMsgIndex].role !== 'user') {
      userMsgIndex--;
    }
    if (userMsgIndex < 0) return;

    const userMsg = project.messages[userMsgIndex];
    const priorHistory = project.messages.slice(0, userMsgIndex);

    setChatError(null);
    const removeRes = await onRemoveMessagesFrom(project.id, userMsg.id);
    if (!removeRes.ok) {
      setChatError(removeRes.error || 'Failed to truncate previous turn before regenerating.');
      return;
    }

    await runPromptStream(userMsg.content, [], priorHistory, userMsg.attachments);
  };

  const handleClearConversation = async () => {
    if (!project || isStreaming || isClearingHistory) {
      return { ok: false, error: 'Cannot clear while streaming.' };
    }
    setIsClearingHistory(true);
    setChatError(null);
    try {
      const res = await onClearMessages(project.id);
      if (!res.ok) setChatError(res.error || 'Failed to clear conversation history.');
      return res;
    } finally {
      setIsClearingHistory(false);
    }
  };

  const handleApplyChanges = async (messageId: string) => {
    if (!project) return;
    setChatError(null);
    const targetMsg = project.messages.find((m) => m.id === messageId);
    const res = await onApplyChanges(project.id, messageId, targetMsg?.pendingChanges);
    if (!res.ok) setChatError(res.error || 'Failed to apply proposed changes.');
  };

  const handleRejectChanges = async (messageId: string) => {
    if (!project) return;
    setChatError(null);
    const res = await onRejectChanges(project.id, messageId);
    if (!res.ok) setChatError(res.error || 'Failed to reject proposed changes.');
  };

  return (
    <aside
      aria-label="Persistent AI Copilot"
      className="h-full flex flex-col pf-station-dock text-white min-h-0 min-w-0 overflow-hidden"
    >
      {/* Compact Dock Header */}
      <div className="h-12 px-3.5 border-b border-[#6EA8FF]/16 bg-[#060B20]/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#8257FF]/35 to-[#42B9FF]/25 border border-[#42B9FF]/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">AI Copilot</div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {project && (
            <>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'code-editor', projectId: project.id })}
                title="Open in Code Lab"
                aria-label="Open project in Code Lab"
                className="p-1.5 rounded-lg text-[#A9B5DC] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors"
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'live-preview', projectId: project.id })}
                title="Open in Preview Station"
                aria-label="Open project in Preview Station"
                className="p-1.5 rounded-lg text-[#A9B5DC] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors"
              >
                <MonitorPlay className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'deployments', initialTab: 'history' })}
                title="Open Deployment Hub"
                aria-label="Open Deployment Hub"
                className="p-1.5 rounded-lg text-[#A9B5DC] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors"
              >
                <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onCollapse}
            title="Collapse AI Copilot"
            aria-label="Collapse AI Copilot"
            className="p-1.5 rounded-lg text-[#A9B5DC] hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Body */}
      {!project ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-2xl bg-[#8257FF]/15 border border-[#42B9FF]/35 flex items-center justify-center text-[#42B9FF]">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-sm font-semibold text-white">
              Select a Project Context
            </h2>
            <p className="text-xs text-[#A9B5DC] leading-relaxed">
              The AI Copilot stays linked to your active project as you move across workspaces.
            </p>
          </div>
          {projects.length > 0 ? (
            <div className="w-full space-y-2 max-w-[240px]">
              <select
                aria-label="Choose project for AI Copilot"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) onSelectProject(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#040714] border border-[#6EA8FF]/25 text-xs text-white focus:outline-none focus:border-[#42B9FF]"
              >
                <option value="" disabled>
                  Select project...
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'ai-builder' })}
                className="w-full py-2 text-xs font-semibold rounded-xl border border-[#6EA8FF]/28 text-[#DDE7FF] hover:border-[#42B9FF]/55 transition-colors"
              >
                Open AI Studio
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create First Project</span>
            </button>
          )}
        </div>
      ) : projectLoading && !project.hydrated ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <Loader2 className="w-6 h-6 text-[#42B9FF] animate-spin" aria-hidden="true" />
          <div className="text-xs text-[#A9B5DC]">
            Syncing context for <span className="text-white font-medium">{project.name}</span>...
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <LeftAIPanel
            projectName={project.name}
            messages={project.messages}
            models={models}
            selectedModel={selectedModel}
            aiMode={aiMode}
            activeFilePath={project.files[0]?.path ?? null}
            isStreaming={isStreaming}
            isClearingHistory={isClearingHistory}
            chatError={chatError}
            onDismissChatError={() => setChatError(null)}
            onSelectModel={onSelectModel}
            onChangeAiMode={setAiMode}
            onSendPrompt={(prompt, atts) => void runPromptStream(prompt, atts)}
            onStopGeneration={() => {
              abortReasonRef.current = 'user';
              abortControllerRef.current?.abort();
            }}
            onRegenerateMessage={(msgId) => void handleRegenerateMessage(msgId)}
            onRetryMessage={(msgId) => void handleRegenerateMessage(msgId)}
            onClearConversation={handleClearConversation}
            onApplyChanges={(msgId) => void handleApplyChanges(msgId)}
            onRejectChanges={(msgId) => void handleRejectChanges(msgId)}
            linkedRepoLabel={
              project.githubLink
                ? `${project.githubLink.fullName} · ${project.githubLink.branch}`
                : undefined
            }
            onOpenPricing={() => onNavigate({ name: 'pricing' })}
          />
        </div>
      )}
    </aside>
  );
}
