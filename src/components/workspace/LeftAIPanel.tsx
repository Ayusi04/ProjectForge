import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileCode,
  GitBranch,
  Info,
  Loader2,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { ATTACHMENT_LIMITS, prepareAttachmentsForComposer } from '../../services/aiService';
import type {
  AIMode,
  AIModelId,
  AIModelOption,
  ChatMessage,
  ComposerAttachment,
} from '../../types';

interface LeftAIPanelProps {
  messages: ChatMessage[];
  models: AIModelOption[];
  selectedModel: AIModelId;
  aiMode: AIMode;
  activeFilePath?: string | null;
  isStreaming: boolean;
  isClearingHistory?: boolean;
  chatError?: string | null;
  onDismissChatError?: () => void;
  onSelectModel: (modelId: AIModelId) => void;
  onChangeAiMode: (mode: AIMode) => void;
  onSendPrompt: (prompt: string, attachments: ComposerAttachment[]) => void;
  onStopGeneration: () => void;
  onRegenerateMessage: (messageId: string) => void;
  onRetryMessage?: (messageId: string) => void;
  onClearConversation: () => Promise<{ ok: boolean; error?: string }> | void;
  onApplyChanges: (messageId: string) => void;
  onRejectChanges: (messageId: string) => void;
  linkedRepoLabel?: string;
  onPushAppliedChanges?: (message: ChatMessage) => void;
  onOpenPricing?: () => void;
}

const MODE_SUGGESTIONS: Record<AIMode, string[]> = {
  ask: [
    'Explain how state and data flow work across the currently open file.',
    'Review the project structure for security or performance improvements.',
    'Summarize how this workspace handles routing and API integration.',
  ],
  edit: [
    'Change the navbar to a transparent glass effect.',
    'Add a CSV export button and summary metric row to the main view.',
    'Refine form validation and error messages in the active file.',
  ],
  scaffold: [
    'Build a modern SaaS landing page with pricing, authentication and dashboard.',
    'Scaffold a complete settings module with tabs, notifications, and billing.',
    'Create an interactive analytics workspace with filterable charts and tables.',
  ],
};

const MODE_META: Record<
  AIMode,
  {
    label: string;
    shortHint: string;
    tooltip: string;
    placeholder: string;
    streamingLabel: string;
    pillClass: string;
  }
> = {
  ask: {
    label: 'Ask',
    shortHint: 'Read-only Q&A',
    tooltip: 'Ask questions and analyze code without modifying project files',
    placeholder: 'Ask a question about the codebase or active file (read-only)...',
    streamingLabel: 'Analyzing codebase & answering...',
    pillClass: 'bg-emerald-500/20 border border-emerald-400/45',
  },
  edit: {
    label: 'Edit',
    shortHint: 'Reviewable diffs',
    tooltip: 'Propose targeted file changes you can inspect, apply, or reject',
    placeholder: 'Request targeted edits (e.g., "Change the navbar to a transparent glass effect")...',
    streamingLabel: 'Synthesizing targeted file diffs...',
    pillClass: 'bg-[#8257FF]/28 border border-[#8257FF]/50',
  },
  scaffold: {
    label: 'Scaffold',
    shortHint: 'Multi-file auto-apply',
    tooltip: 'Generate multi-file features and apply validated changes automatically',
    placeholder: 'Describe an app or feature to scaffold (e.g., "Build a modern SaaS landing page...")...',
    streamingLabel: 'Scaffolding multi-file updates...',
    pillClass: 'bg-[#42B9FF]/22 border border-[#42B9FF]/45',
  },
};

export function LeftAIPanel({
  messages,
  models,
  selectedModel,
  aiMode,
  activeFilePath,
  isStreaming,
  isClearingHistory = false,
  chatError = null,
  onDismissChatError,
  onSelectModel,
  onChangeAiMode,
  onSendPrompt,
  onStopGeneration,
  onRegenerateMessage,
  onRetryMessage,
  onClearConversation,
  onApplyChanges,
  onRejectChanges,
  linkedRepoLabel,
  onPushAppliedChanges,
  onOpenPricing,
}: LeftAIPanelProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedOpsId, setExpandedOpsId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const activeModelOption = models.find((m) => m.id === selectedModel) ?? models[0];
  const isModelConfigured = activeModelOption ? activeModelOption.configured : true;

  const groupedModels = {
    gemini: models.filter((m) => m.provider === 'gemini'),
    openai: models.filter((m) => m.provider === 'openai'),
    anthropic: models.filter((m) => m.provider === 'anthropic'),
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming || isClearingHistory) return;
    setAttachmentError(null);
    onSendPrompt(input.trim(), attachments);
    setInput('');
    setAttachments([]);
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    navigator.clipboard?.writeText(msg.content);
    setCopiedId(msg.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachmentError(null);
    const { accepted, rejectedReasons } = await prepareAttachmentsForComposer(
      Array.from(files),
      attachments
    );
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }
    if (rejectedReasons.length > 0) {
      setAttachmentError(rejectedReasons.join(' '));
    }
  };

  const handleConfirmClearClick = async () => {
    const res = await onClearConversation();
    if (!res || res.ok) {
      setConfirmClear(false);
    }
  };

  const currentModeMeta = MODE_META[aiMode];
  const promptSuggestions = MODE_SUGGESTIONS[aiMode];

  return (
    <section
      aria-label="AI conversation panel"
      className="flex flex-col h-full bg-[#0B0B1B]/95 backdrop-blur-xl min-h-0"
    >
      {/* Header with 3-Mode Selector & Clear Confirmation */}
      <div className="px-3.5 py-2.5 border-b border-white/[0.08] bg-[#100C20]/85 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
            <span className="text-xs font-semibold text-white whitespace-nowrap">AI Architect</span>
          </div>
          <div
            role="radiogroup"
            aria-label="AI execution mode"
            className="flex items-center p-0.5 rounded-lg bg-[#080817] border border-white/[0.08]"
          >
            {(['ask', 'edit', 'scaffold'] as AIMode[]).map((modeKey) => {
              const meta = MODE_META[modeKey];
              const isSelected = aiMode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  title={meta.tooltip}
                  disabled={isStreaming}
                  onClick={() => onChangeAiMode(modeKey)}
                  className={`relative px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
                    isSelected ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="pf-ai-mode-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className={`absolute inset-0 rounded-md ${meta.pillClass}`}
                    />
                  )}
                  <span className="relative z-10">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {messages.length > 0 && !isStreaming && (
          <div className="shrink-0">
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isClearingHistory}
                  onClick={() => void handleConfirmClearClick()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#DDD6FE] hover:text-white px-2 py-0.5 rounded-md bg-[#8257FF]/25 border border-[#C4B5FD]/40 disabled:opacity-50"
                >
                  {isClearingHistory && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                  <span>Confirm</span>
                </button>
                <button
                  type="button"
                  disabled={isClearingHistory}
                  onClick={() => setConfirmClear(false)}
                  className="text-[11px] text-[#B6A8D9] hover:text-white px-1.5 py-0.5 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                aria-label="Clear conversation"
                title="Clear conversation"
                className="p-1.5 text-[#B6A8D9] hover:text-white rounded-lg hover:bg-white/[0.06] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Active Editor Context Bar */}
      <div className="px-3.5 py-1.5 border-b border-white/[0.06] bg-[#080817]/80 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 text-[#B6A8D9]">
          <FileCode className="w-3 h-3 text-[#42B9FF] shrink-0" aria-hidden="true" />
          <span className="shrink-0 text-[#8F85B8]">Active file:</span>
          {activeFilePath ? (
            <span
              title={activeFilePath}
              className="font-mono text-[#DDD6FE] truncate"
            >
              {activeFilePath}
            </span>
          ) : (
            <span className="text-[#8F85B8] italic">None selected</span>
          )}
        </div>
        <span className="text-[10px] text-[#A99FD1] shrink-0 whitespace-nowrap">
          {currentModeMeta.shortHint}
        </span>
      </div>

      {/* Live Generation Progress Indicator */}
      <AnimatePresence>
        {isStreaming && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 py-2 bg-gradient-to-r from-[#8257FF]/18 to-[#42B9FF]/12 border-b border-[#8257FF]/30 flex items-center justify-between gap-2 text-[11px] shrink-0"
          >
            <span className="flex items-center gap-2 text-[#42B9FF] font-medium min-w-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span className="truncate">{currentModeMeta.streamingLabel}</span>
            </span>
            <span className="font-mono text-[10px] text-[#C4B5FD] shrink-0">STREAMING</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistence / Action Error Banner */}
      {chatError && (
        <div
          role="alert"
          className="mx-3 mt-3 p-2.5 rounded-xl bg-[#211638] border border-[#C4B5FD]/40 text-xs text-[#EDE9FE] flex items-start justify-between gap-2 shrink-0"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed break-words">{chatError}</span>
          </div>
          {onDismissChatError && (
            <button
              type="button"
              onClick={onDismissChatError}
              aria-label="Dismiss AI error"
              className="p-0.5 rounded text-[#B6A8D9] hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Unconfigured Provider Notice */}
      {!isModelConfigured && activeModelOption && (
        <div className="mx-3 mt-3 p-3 rounded-xl bg-[#211638] border border-[#8257FF]/35 text-xs text-[#DDD6FE] flex items-start gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-medium text-white">{activeModelOption.providerLabel} is not configured</p>
            <p className="text-[11px] text-[#B6A8D9] leading-relaxed">
              {activeModelOption.optional
                ? `${activeModelOption.providerLabel} is an optional integration. Configure ${activeModelOption.envVarName} on the server later, or use Gemini as the default provider.`
                : `Configure ${activeModelOption.envVarName} in Settings > Secrets on the server to run Gemini requests.`}
            </p>
            {activeModelOption.provider !== 'gemini' && (
              <button
                type="button"
                onClick={() =>
                  onSelectModel(models.find((m) => m.isDefault)?.id ?? 'gemini-4-hydrogen')
                }
                className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#8257FF]/20 border border-[#8257FF]/40 text-white hover:bg-[#8257FF]/30 transition-colors"
              >
                Switch to Gemini (Default)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#080817]/80 border border-white/[0.08] text-center space-y-2 mt-4">
            <Sparkles className="w-5 h-5 text-[#8257FF] mx-auto" />
            <p className="text-xs font-semibold text-white">Start building with ProjectForge AI</p>
            <p className="text-[11px] text-[#B6A8D9] leading-relaxed">
              Use <span className="text-emerald-300">Ask</span> for read-only analysis,{' '}
              <span className="text-[#C4B5FD]">Edit</span> for reviewable file diffs, or{' '}
              <span className="text-[#42B9FF]">Scaffold</span> to generate multi-file features.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className={`rounded-2xl p-3.5 text-sm leading-relaxed border ${
                msg.role === 'user'
                  ? 'bg-gradient-to-br from-[#8257FF]/20 to-[#1A1432] border-[#8257FF]/38 text-white ml-4'
                  : 'bg-[#100C20]/90 border-white/[0.08] text-[#EDE9FE]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#B6A8D9] mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`font-semibold truncate ${
                      msg.role === 'assistant' ? 'text-[#42B9FF]' : 'text-[#DDD6FE]'
                    }`}
                  >
                    {msg.role === 'user'
                      ? 'You'
                      : models.find((m) => m.id === msg.modelId)?.name ?? 'ProjectForge AI'}
                  </span>
                  {msg.role === 'assistant' && msg.mode && (
                    <span className="text-[10px] font-mono uppercase tracking-wide text-[#A99FD1] px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] shrink-0">
                      {msg.mode}
                    </span>
                  )}
                  {msg.role === 'assistant' && msg.aborted && !msg.isStreaming && (
                    <span className="text-[10px] font-mono uppercase tracking-wide text-amber-300 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-400/25 shrink-0">
                      Stopped
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span>{msg.timestamp}</span>
                  {msg.role === 'assistant' && !msg.isStreaming && (msg.content || msg.aborted) && (
                    <>
                      {msg.content && (
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          aria-label="Copy response"
                          title="Copy response"
                          className="p-1 text-[#B6A8D9] hover:text-white rounded"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3 h-3 text-[#42B9FF]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                      {!isStreaming && !isClearingHistory && (
                        <button
                          type="button"
                          onClick={() => onRegenerateMessage(msg.id)}
                          aria-label="Regenerate response"
                          title="Regenerate response"
                          className="p-1 text-[#B6A8D9] hover:text-white rounded"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {msg.error ? (
                <div className="p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] space-y-2">
                  <div className="flex items-center gap-1.5 font-medium text-[#C4B5FD]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {msg.errorCode === 'PROVIDER_NOT_CONFIGURED' || msg.errorCode === 'MISSING_API_KEY'
                        ? 'Provider Not Configured'
                        : msg.errorCode === 'AI_RATE_LIMIT_EXCEEDED' || msg.errorCode === 'RATE_LIMIT_EXCEEDED'
                          ? 'Rate Limit Reached'
                          : msg.errorCode === 'INSUFFICIENT_CREDITS' ||
                              msg.errorCode === 'USAGE_LIMIT_EXCEEDED' ||
                              msg.errorCode === 'PLAN_MODEL_RESTRICTED' ||
                              msg.errorCode === 'PLAN_PROVIDER_RESTRICTED'
                            ? 'Plan Quota or Tier Restriction'
                            : 'Generation Error'}
                    </span>
                  </div>
                  <p className="leading-relaxed">{msg.error}</p>
                  {msg.retryAfterSeconds && msg.retryAfterSeconds > 0 && (
                    <p className="text-[11px] text-[#B6A8D9]">
                      Suggested wait before retrying: {msg.retryAfterSeconds}s.
                    </p>
                  )}
                  {msg.envVarHint && (
                    <p className="text-[11px] text-[#B6A8D9]">
                      Optional integration key <span className="font-mono">{msg.envVarHint}</span> is not configured on the server.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {msg.retryable && onRetryMessage && !isStreaming && !isClearingHistory && (
                      <button
                        type="button"
                        onClick={() => onRetryMessage(msg.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#42B9FF]/15 border border-[#42B9FF]/40 text-white hover:bg-[#42B9FF]/25 transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}
                    {(msg.errorCode === 'PROVIDER_NOT_CONFIGURED' || msg.errorCode === 'MISSING_API_KEY') &&
                      activeModelOption?.provider !== 'gemini' && (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectModel(models.find((m) => m.isDefault)?.id ?? 'gemini-4-hydrogen')
                          }
                          className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#211638] border border-white/10 text-[#DDD6FE] hover:bg-white/10 transition-colors"
                        >
                          Use Gemini (Default)
                        </button>
                      )}
                    {onOpenPricing &&
                      (msg.errorCode === 'INSUFFICIENT_CREDITS' ||
                        msg.errorCode === 'USAGE_LIMIT_EXCEEDED' ||
                        msg.errorCode === 'PLAN_MODEL_RESTRICTED' ||
                        msg.errorCode === 'PLAN_PROVIDER_RESTRICTED') && (
                        <button
                          type="button"
                          onClick={onOpenPricing}
                          className="btn-purple-gradient inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg"
                        >
                          View Plans &amp; Upgrade
                        </button>
                      )}
                  </div>
                </div>
              ) : (
                <div className="whitespace-pre-wrap text-[13px]">
                  {msg.content || (msg.isStreaming ? 'Thinking...' : '')}
                  {msg.isStreaming && (
                    <span className="inline-flex items-center gap-1.5 ml-2 text-xs text-[#42B9FF]">
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                    </span>
                  )}
                </div>
              )}

              {msg.attachments && msg.attachments.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {msg.attachments.map((att) => (
                    <span
                      key={att.id}
                      className="text-[11px] font-mono text-[#DDD6FE] bg-[#211638] border border-white/10 rounded-md px-2 py-0.5"
                    >
                      {att.name} ({att.sizeLabel})
                    </span>
                  ))}
                </div>
              )}

              {/* Pending or Applied AI Change Set */}
              {msg.pendingChanges && (
                <div className="mt-3 p-3 rounded-xl bg-[#211638] border border-[#8257FF]/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-white">
                      Proposed Changes ({msg.pendingChanges.operations.length})
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        msg.pendingChanges.status === 'applied'
                          ? 'text-[#42B9FF]'
                          : msg.pendingChanges.status === 'rejected'
                            ? 'text-[#B6A8D9]/70'
                            : 'text-[#C4B5FD]'
                      }`}
                    >
                      {msg.pendingChanges.status === 'applied'
                        ? 'Applied'
                        : msg.pendingChanges.status === 'rejected'
                          ? 'Rejected'
                          : 'Awaiting Review'}
                    </span>
                  </div>

                  <p className="text-[11px] text-[#B6A8D9]">{msg.pendingChanges.summary}</p>

                  <ul className="space-y-1">
                    {msg.pendingChanges.operations.map((op) => (
                      <li
                        key={op.path}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#DDD6FE] py-1 px-2 rounded-lg bg-[#080817] border border-white/[0.06]"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <FileCode className="w-3 h-3 text-[#42B9FF] shrink-0" aria-hidden="true" />
                          <span className="truncate">{op.path}</span>
                        </span>
                        <span
                          className={`text-[10px] shrink-0 ${
                            op.action === 'delete' ? 'text-[#C4B5FD]' : 'text-[#8257FF]'
                          }`}
                        >
                          {op.action === 'delete' ? 'DEL' : 'UPD'}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => setExpandedOpsId(expandedOpsId === msg.id ? null : msg.id)}
                    className="text-[11px] text-[#B6A8D9] hover:text-[#42B9FF] underline underline-offset-2"
                  >
                    {expandedOpsId === msg.id ? 'Hide code diff preview' : 'Inspect proposed code'}
                  </button>

                  {expandedOpsId === msg.id && (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {msg.pendingChanges.operations.map((op) => (
                        <div key={op.path} className="rounded-lg border border-white/10 overflow-hidden">
                          <div className="px-2 py-1 bg-[#080817] font-mono text-[10px] text-[#B6A8D9]">
                            {op.path}
                          </div>
                          <pre className="p-2 text-[10px] font-mono text-[#DDD6FE] overflow-x-auto max-h-32 bg-[#080817]/80">
                            <code>{op.action === 'delete' ? '// File will be deleted' : op.content}</code>
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.pendingChanges.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onApplyChanges(msg.id)}
                        className="flex-1 py-1.5 px-3 text-xs font-semibold text-white rounded-lg btn-purple-gradient"
                      >
                        Apply Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectChanges(msg.id)}
                        className="py-1.5 px-3 text-xs font-medium text-[#DDD6FE] rounded-lg border border-white/10 hover:bg-white/[0.06] transition-colors"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {msg.pendingChanges.status === 'applied' && onPushAppliedChanges && (
                    <div className="pt-1 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#B6A8D9] font-mono truncate">
                        {linkedRepoLabel || 'GitHub not linked'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPushAppliedChanges(msg)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white rounded-lg bg-[#080817] border border-white/10 hover:border-[#8257FF]/50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <GitBranch className="w-3 h-3 text-[#8257FF]" aria-hidden="true" />
                        <span>Commit &amp; Push</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!msg.pendingChanges && msg.changedFiles && msg.changedFiles.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-1">
                  <span className="block text-[11px] text-[#B6A8D9]">Modified files</span>
                  {msg.changedFiles.map((file) => (
                    <div
                      key={file}
                      className="flex items-center gap-1.5 text-[11px] font-mono text-[#42B9FF]"
                    >
                      <FileCode className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{file}</span>
                    </div>
                  ))}
                </div>
              )}

              {msg.role === 'assistant' && !msg.isStreaming && msg.usage && msg.usage.totalTokens > 0 && (
                <div className="mt-2 pt-1.5 border-t border-white/[0.05] flex items-center justify-between text-[10px] font-mono text-[#8F85B8]">
                  <span>
                    {msg.usage.totalTokens.toLocaleString()} tokens
                    {msg.usage.source === 'estimated' ? ' (est.)' : ''}
                  </span>
                  {typeof msg.usage.creditsUsed === 'number' && (
                    <span>{msg.usage.creditsUsed} credits</span>
                  )}
                </div>
              )}
            </motion.div>
          ))
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Prompt Suggestions */}
      <div className="px-4 py-2 border-t border-white/[0.08] space-y-1.5 shrink-0 bg-[#080817]/75">
        <div className="flex items-center justify-between text-[11px] text-[#B6A8D9]">
          <span>Prompt examples</span>
          <span className="inline-flex items-center gap-1">
            <Info className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
            <span>{currentModeMeta.shortHint}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {promptSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setInput(suggestion)}
              className="text-left text-[11px] text-[#DDD6FE] hover:text-white bg-[#211638] border border-white/[0.08] hover:border-[#8257FF]/45 rounded-lg px-2.5 py-1 transition-colors truncate max-w-full"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-white/[0.08] bg-[#080817]/90 space-y-2.5 shrink-0"
      >
        {attachmentError && (
          <div
            role="alert"
            className="p-2 rounded-lg bg-[#211638] border border-[#C4B5FD]/35 text-[11px] text-[#EDE9FE] flex items-start justify-between gap-2"
          >
            <span className="leading-snug">{attachmentError}</span>
            <button
              type="button"
              onClick={() => setAttachmentError(null)}
              aria-label="Dismiss attachment warning"
              className="text-[#B6A8D9] hover:text-white shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#DDD6FE] bg-[#211638] border border-white/10 rounded-md px-2 py-1"
              >
                <span className="truncate max-w-[140px]">
                  {att.name} ({att.sizeLabel})
                </span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  aria-label={`Remove ${att.name}`}
                  className="text-[#B6A8D9] hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="pf-animated-border p-[1px] rounded-xl">
          <textarea
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder={currentModeMeta.placeholder}
            aria-label="Prompt input"
            className="w-full px-3 py-2.5 text-sm rounded-[11px] bg-[#080817] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none resize-none leading-relaxed block"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".ts,.tsx,.js,.jsx,.mjs,.cjs,.json,.md,.txt,.sql,.css,.scss,.html,.yml,.yaml,.toml,.xml,.csv,.graphql,.prisma"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files)}
            />
            <button
              type="button"
              disabled={attachments.length >= ATTACHMENT_LIMITS.maxCount || isStreaming}
              onClick={() => fileInputRef.current?.click()}
              title={`Attach up to ${ATTACHMENT_LIMITS.maxCount} text/code files (max 64 KB each)`}
              aria-label="Attach specification, code, or schema file"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#DDD6FE] hover:text-white rounded-lg border border-white/[0.1] bg-[#211638] hover:border-[#8257FF]/45 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Paperclip className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>Attach{attachments.length > 0 ? ` (${attachments.length}/${ATTACHMENT_LIMITS.maxCount})` : ''}</span>
            </button>

            <select
              aria-label="Select AI model"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value as AIModelId)}
              className="bg-[#211638] border border-white/[0.1] text-white text-xs rounded-lg px-2 py-1.5 max-w-[148px] truncate focus:outline-none focus:border-[#8257FF]"
            >
              <optgroup label="Google Gemini (Default)">
                {groupedModels.gemini.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.isDefault ? '(Default)' : ''} {m.configured ? '' : '(Not configured)'}
                  </option>
                ))}
              </optgroup>
              <optgroup label="OpenAI (Optional)">
                {groupedModels.openai.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.configured ? '' : '(Not configured)'}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Anthropic (Optional)">
                {groupedModels.anthropic.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.configured ? '' : '(Not configured)'}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStopGeneration}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#DDD6FE] rounded-xl bg-[#8257FF]/25 border border-[#C4B5FD]/45 hover:bg-[#8257FF]/35 transition-all whitespace-nowrap shrink-0"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() || isClearingHistory}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
            >
              <span>Send</span>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
