import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Database,
  FileCode,
  FileText,
  GitBranch,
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
  ChatAttachment,
  ChatMessage,
  ComposerAttachment,
} from '../../types';
import {
  computeRemainingCountdownSeconds,
  extractMessageMetadata,
  getErrorPresentation,
  shouldSubmitComposerKeyDown,
} from './aiChatHelpers';
import { SafeMarkdown } from './SafeMarkdown';

export interface LeftAIPanelProps {
  projectName?: string;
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

const AI_MODES: AIMode[] = ['ask', 'edit', 'scaffold'];

const MODE_SUGGESTIONS: Record<AIMode, Array<{ title: string; prompt: string }>> = {
  ask: [
    {
      title: 'Explain active file',
      prompt: 'Explain how state and data flow work across the currently open file.',
    },
    {
      title: 'Architecture & security review',
      prompt: 'Review the project structure for security or performance improvements.',
    },
    {
      title: 'Trace routing & APIs',
      prompt: 'Summarize how this workspace handles routing and API integration.',
    },
  ],
  edit: [
    {
      title: 'Refine header styling',
      prompt: 'Change the navbar to a transparent glass effect.',
    },
    {
      title: 'Add export & summary metrics',
      prompt: 'Add a CSV export button and summary metric row to the main view.',
    },
    {
      title: 'Improve form validation',
      prompt: 'Refine form validation and error messages in the active file.',
    },
  ],
  scaffold: [
    {
      title: 'SaaS landing & dashboard',
      prompt: 'Build a modern SaaS landing page with pricing, authentication and dashboard.',
    },
    {
      title: 'Settings & billing module',
      prompt: 'Scaffold a complete settings module with tabs, notifications, and billing.',
    },
    {
      title: 'Interactive analytics view',
      prompt: 'Create an interactive analytics workspace with filterable charts and tables.',
    },
  ],
};

const MODE_META: Record<
  AIMode,
  {
    label: string;
    shortHint: string;
    emptyDescription: string;
    tooltip: string;
    placeholder: string;
    streamingLabel: string;
    pillClass: string;
  }
> = {
  ask: {
    label: 'Ask',
    shortHint: 'Read-only Q&A',
    emptyDescription:
      'Ask questions, trace logic, or request an architecture review without modifying any workspace files.',
    tooltip: 'Ask questions and analyze code without modifying project files',
    placeholder: 'Ask a question about the codebase or active file (read-only)...',
    streamingLabel: 'Analyzing codebase and writing response...',
    pillClass: 'bg-emerald-500/20 border border-emerald-400/45',
  },
  edit: {
    label: 'Edit',
    shortHint: 'Reviewable diffs',
    emptyDescription:
      'Describe targeted changes to inspect proposed code diffs before applying or rejecting them.',
    tooltip: 'Propose targeted file changes you can inspect, apply, or reject',
    placeholder: 'Request targeted edits (e.g., "Refine validation in the active file")...',
    streamingLabel: 'Synthesizing targeted file diffs...',
    pillClass: 'bg-[#8257FF]/28 border border-[#8257FF]/50',
  },
  scaffold: {
    label: 'Scaffold',
    shortHint: 'Multi-file auto-apply',
    emptyDescription:
      'Generate multi-file features or full views and apply validated file operations automatically.',
    tooltip: 'Generate multi-file features and apply validated changes automatically',
    placeholder: 'Describe a feature or view to scaffold across files...',
    streamingLabel: 'Scaffolding multi-file updates...',
    pillClass: 'bg-[#42B9FF]/22 border border-[#42B9FF]/45',
  },
};

function AttachmentKindIcon({ kind }: { kind: ChatAttachment['kind'] }) {
  if (kind === 'schema') {
    return <Database className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" aria-hidden="true" />;
  }
  if (kind === 'code') {
    return <FileCode className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" aria-hidden="true" />;
  }
  return <FileText className="w-3.5 h-3.5 text-[#93C5FD] shrink-0" aria-hidden="true" />;
}

function ErrorMessageCard({
  msg,
  activeModelOption,
  models,
  isStreaming,
  isClearingHistory,
  onRetryMessage,
  onSelectModel,
  onOpenPricing,
}: {
  msg: ChatMessage;
  activeModelOption?: AIModelOption;
  models: AIModelOption[];
  isStreaming: boolean;
  isClearingHistory: boolean;
  onRetryMessage?: (messageId: string) => void;
  onSelectModel: (modelId: AIModelId) => void;
  onOpenPricing?: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const remainingSeconds = computeRemainingCountdownSeconds(msg.rateLimitResetAt, nowMs);

  useEffect(() => {
    if (!msg.rateLimitResetAt || remainingSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const nextNow = Date.now();
      setNowMs(nextNow);
      if (computeRemainingCountdownSeconds(msg.rateLimitResetAt, nextNow) <= 0) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [msg.rateLimitResetAt, remainingSeconds]);

  const presentation = getErrorPresentation(msg);
  const canRetryNow = Boolean(
    msg.retryable && onRetryMessage && !isStreaming && !isClearingHistory && remainingSeconds === 0
  );

  return (
    <div
      role="alert"
      className="p-3 rounded-xl bg-[#1E1436] border border-[#C4B5FD]/35 text-xs text-[#EDE9FE] space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[#DDD6FE]">
          <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <span>{presentation.title}</span>
        </div>
        {remainingSeconds > 0 && (
          <span
            aria-live="polite"
            className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-[#7DD3FC]"
          >
            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Retry in {remainingSeconds}s</span>
          </span>
        )}
      </div>

      <p className="leading-relaxed text-[#F3EEFF]">{msg.error}</p>

      {presentation.guidance && (
        <p className="text-[11px] text-[#C8BEE8] leading-relaxed">{presentation.guidance}</p>
      )}

      {!msg.rateLimitResetAt && msg.retryAfterSeconds && msg.retryAfterSeconds > 0 && (
        <p className="text-[11px] font-mono tabular-nums text-[#C8BEE8]">
          Suggested retry window: {msg.retryAfterSeconds}s
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {msg.retryable && onRetryMessage && (
          <button
            type="button"
            disabled={!canRetryNow}
            onClick={() => onRetryMessage(msg.id)}
            aria-label={
              remainingSeconds > 0
                ? `Retry available in ${remainingSeconds} seconds`
                : 'Retry failed AI request'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#42B9FF]/18 border border-[#42B9FF]/45 text-white hover:bg-[#42B9FF]/28 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            <span>{remainingSeconds > 0 ? `Retry in ${remainingSeconds}s` : 'Retry Request'}</span>
          </button>
        )}

        {presentation.category === 'provider' && activeModelOption?.provider !== 'gemini' && (
          <button
            type="button"
            onClick={() =>
              onSelectModel(models.find((m) => m.isDefault)?.id ?? 'gemini-4-hydrogen')
            }
            className="inline-flex items-center px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-[#0B0B1B] border border-white/15 text-[#EDE9FE] hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
          >
            Switch to Gemini (Default)
          </button>
        )}

        {presentation.category === 'quota' && onOpenPricing && (
          <button
            type="button"
            onClick={onOpenPricing}
            className="btn-purple-gradient inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
          >
            <span>View Plans &amp; Upgrade</span>
            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function LeftAIPanel({
  projectName,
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
  const [srAnnouncement, setSrAnnouncement] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  // Gently resize textarea height to fit multi-line prompts up to max-h-40
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(160, Math.max(72, el.scrollHeight))}px`;
  }, [input]);

  const activeModelOption = models.find((m) => m.id === selectedModel) ?? models[0];
  const isModelConfigured = activeModelOption ? activeModelOption.configured : true;

  const groupedModels = {
    gemini: models.filter((m) => m.provider === 'gemini'),
    openai: models.filter((m) => m.provider === 'openai'),
    anthropic: models.filter((m) => m.provider === 'anthropic'),
  };

  const submitPrompt = () => {
    if (!input.trim() || isStreaming || isClearingHistory) return;
    setAttachmentError(null);
    onSendPrompt(input.trim(), attachments);
    setInput('');
    setAttachments([]);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitPrompt();
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      shouldSubmitComposerKeyDown({
        key: e.key,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        isComposing: e.nativeEvent?.isComposing,
      })
    ) {
      e.preventDefault();
      submitPrompt();
    }
  };

  const handleModeKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (isStreaming) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = AI_MODES[(currentIndex + 1) % AI_MODES.length]!;
      onChangeAiMode(next);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = AI_MODES[(currentIndex - 1 + AI_MODES.length) % AI_MODES.length]!;
      onChangeAiMode(prev);
    }
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    void navigator.clipboard?.writeText(msg.content);
    setCopiedId(msg.id);
    setSrAnnouncement('Response copied to clipboard');
    window.setTimeout(() => {
      setCopiedId(null);
      setSrAnnouncement('');
    }, 1600);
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

  const handlePickSuggestion = (prompt: string) => {
    setInput(prompt);
    textareaRef.current?.focus();
  };

  const currentModeMeta = MODE_META[aiMode];
  const promptSuggestions = MODE_SUGGESTIONS[aiMode];

  return (
    <section
      aria-label="AI conversation panel"
      className="flex flex-col h-full bg-[#0B0B1B]/95 backdrop-blur-xl min-h-0"
    >
      <span className="sr-only" role="status" aria-live="polite">
        {srAnnouncement}
      </span>

      {/* Header with 3-Mode Selector & Clear Confirmation */}
      <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#100C20]/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-[#9B77FF]" aria-hidden="true" />
            <h2 className="font-display text-xs font-semibold text-white whitespace-nowrap m-0">
              AI Architect
            </h2>
          </div>

          <div
            role="radiogroup"
            aria-label="AI execution mode"
            className="flex items-center p-0.5 rounded-lg bg-[#080817] border border-white/[0.09]"
          >
            {AI_MODES.map((modeKey, idx) => {
              const meta = MODE_META[modeKey];
              const isSelected = aiMode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  title={meta.tooltip}
                  disabled={isStreaming}
                  onClick={() => onChangeAiMode(modeKey)}
                  onKeyDown={(e) => handleModeKeyDown(e, idx)}
                  className={`relative px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF] ${
                    isSelected ? 'text-white' : 'text-[#C8BEE8] hover:text-white'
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
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-white px-2.5 py-1 rounded-md bg-[#8257FF]/30 border border-[#C4B5FD]/45 hover:bg-[#8257FF]/40 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                >
                  {isClearingHistory && <Loader2 className="w-2.5 h-2.5 animate-spin" aria-hidden="true" />}
                  <span>Confirm</span>
                </button>
                <button
                  type="button"
                  disabled={isClearingHistory}
                  onClick={() => setConfirmClear(false)}
                  className="text-[11px] text-[#C8BEE8] hover:text-white px-1.5 py-1 rounded-md disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                aria-label="Clear conversation history"
                title="Clear conversation"
                className="p-1.5 text-[#C8BEE8] hover:text-white rounded-lg hover:bg-white/[0.07] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Active Editor Context Bar */}
      <div className="px-4 py-1.5 border-b border-white/[0.06] bg-[#080817]/85 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 text-[#C8BEE8]">
          <FileCode className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" aria-hidden="true" />
          <span className="shrink-0 text-[#A99FD1]">Active file:</span>
          {activeFilePath ? (
            <span title={activeFilePath} className="font-mono text-[#ECE8FF] truncate">
              {activeFilePath}
            </span>
          ) : (
            <span className="text-[#A99FD1] italic">None selected</span>
          )}
        </div>
        <span className="text-[11px] text-[#B8AEE0] shrink-0 whitespace-nowrap">
          {currentModeMeta.shortHint}
        </span>
      </div>

      {/* Live Generation Progress Indicator */}
      <AnimatePresence>
        {isStreaming && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="px-4 py-2 bg-gradient-to-r from-[#8257FF]/16 to-[#42B9FF]/10 border-b border-[#8257FF]/28 flex items-center justify-between gap-2 text-[11px] shrink-0"
          >
            <span className="flex items-center gap-2 text-[#7DD3FC] font-medium min-w-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span className="truncate">{currentModeMeta.streamingLabel}</span>
            </span>
            <span className="text-[11px] text-[#D5CCF0] shrink-0">Streaming</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistence / Action Error Banner */}
      {chatError && (
        <div
          role="alert"
          className="mx-4 mt-3 p-3 rounded-xl bg-[#1E1436] border border-[#C4B5FD]/40 text-xs text-[#F3EEFF] flex items-start justify-between gap-2.5 shrink-0"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24] shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed break-words">{chatError}</span>
          </div>
          {onDismissChatError && (
            <button
              type="button"
              onClick={onDismissChatError}
              aria-label="Dismiss error banner"
              className="p-1 rounded text-[#C8BEE8] hover:text-white hover:bg-white/[0.08] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Unconfigured Provider Notice */}
      {!isModelConfigured && activeModelOption && (
        <div
          role="status"
          className="mx-4 mt-3 p-3 rounded-xl bg-[#1B1332] border border-[#8257FF]/38 text-xs text-[#EDE9FE] flex items-start gap-2.5 shrink-0"
        >
          <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-semibold text-white m-0">
              {activeModelOption.providerLabel} is not configured
            </p>
            <p className="text-[11px] text-[#C8BEE8] leading-relaxed m-0">
              {activeModelOption.optional
                ? `${activeModelOption.providerLabel} is optional. Configure ${activeModelOption.envVarName} on the server, or switch to Gemini.`
                : `Configure ${activeModelOption.envVarName} in server environment secrets to run Gemini requests.`}
            </p>
            {activeModelOption.provider !== 'gemini' && (
              <button
                type="button"
                onClick={() =>
                  onSelectModel(models.find((m) => m.isDefault)?.id ?? 'gemini-4-hydrogen')
                }
                className="inline-flex items-center px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-[#8257FF]/24 border border-[#8257FF]/45 text-white hover:bg-[#8257FF]/34 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
              >
                Switch to Gemini (Default)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conversation Log */}
      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-label="Conversation messages"
        className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0"
      >
        {messages.length === 0 ? (
          <div className="my-4 p-5 rounded-2xl bg-[#110D22]/90 border border-white/[0.08] space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-[#7DD3FC] font-medium">
                <Sparkles className="w-3.5 h-3.5 text-[#9B77FF]" aria-hidden="true" />
                <span>{currentModeMeta.label} mode</span>
                {projectName && (
                  <>
                    <span aria-hidden="true" className="text-[#6F6699]">·</span>
                    <span className="text-[#C8BEE8] truncate">{projectName}</span>
                  </>
                )}
              </div>
              <h3 className="font-display text-[15px] font-semibold text-white m-0">
                Build, inspect, and iterate with ProjectForge AI
              </h3>
              <p className="text-xs text-[#C8BEE8] leading-relaxed m-0">
                {currentModeMeta.emptyDescription}
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-medium text-[#B8AEE0] m-0">
                Suggested prompts for {currentModeMeta.label} mode
              </p>
              <div className="space-y-2">
                {promptSuggestions.map((item) => (
                  <button
                    key={item.prompt}
                    type="button"
                    onClick={() => handlePickSuggestion(item.prompt)}
                    className="w-full text-left p-3 rounded-xl bg-[#090818] border border-white/[0.08] hover:border-[#8257FF]/45 hover:bg-[#15102B] transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-xs font-semibold text-white group-hover:text-[#7DD3FC] transition-colors">
                        {item.title}
                      </span>
                      <ArrowUpRight
                        className="w-3.5 h-3.5 text-[#8E84B8] group-hover:text-[#7DD3FC] shrink-0 transition-colors"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-[11.5px] text-[#C8BEE8] leading-snug m-0 line-clamp-2">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const isAborted = Boolean(
              msg.aborted || msg.status === 'aborted' || msg.errorCode === 'STREAM_ABORTED'
            );
            const meta = extractMessageMetadata(msg, models);
            const authorLabel = isUser ? 'You' : meta.modelName ?? 'ProjectForge AI';

            return (
              <motion.article
                key={msg.id}
                aria-label={`${isUser ? 'Your message' : `Assistant response from ${authorLabel}`}`}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className={`rounded-2xl p-4 border ${
                  isUser
                    ? 'bg-[#1A1335] border-[#8257FF]/35 text-white ml-5'
                    : 'bg-[#110D22]/95 border-white/[0.08] text-[#ECE8FF]'
                }`}
              >
                {/* Unboxed Message Header Metadata */}
                <div className="flex items-start justify-between gap-2 text-[11px] text-[#B8AEE0] mb-2.5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                    <span
                      className={`font-semibold truncate ${
                        isUser ? 'text-[#E9E2FF]' : 'text-[#68C3FF]'
                      }`}
                    >
                      {authorLabel}
                    </span>

                    {!isUser && meta.providerLabel && (
                      <>
                        <span aria-hidden="true" className="text-[#6F6699]">·</span>
                        <span className="text-[#C8BEE8]">{meta.providerLabel}</span>
                      </>
                    )}

                    {msg.mode && (
                      <>
                        <span aria-hidden="true" className="text-[#6F6699]">·</span>
                        <span className="capitalize text-[#C8BEE8]">{msg.mode}</span>
                      </>
                    )}

                    {!isUser && isAborted && !msg.isStreaming && (
                      <>
                        <span aria-hidden="true" className="text-[#6F6699]">·</span>
                        <span className="font-medium text-[#FCD34D]">Stopped</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="tabular-nums text-[#A99FD1] mr-0.5">{msg.timestamp}</span>
                    {!isUser && !msg.isStreaming && (msg.content || isAborted) && (
                      <>
                        {msg.content && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            aria-label="Copy assistant response"
                            title="Copy response"
                            className="p-1 text-[#C8BEE8] hover:text-white hover:bg-white/[0.07] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        {!isStreaming && !isClearingHistory && (
                          <button
                            type="button"
                            onClick={() => onRegenerateMessage(msg.id)}
                            aria-label="Regenerate response"
                            title="Regenerate response"
                            className="p-1 text-[#C8BEE8] hover:text-white hover:bg-white/[0.07] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Message Body */}
                {msg.error ? (
                  <ErrorMessageCard
                    msg={msg}
                    activeModelOption={activeModelOption}
                    models={models}
                    isStreaming={isStreaming}
                    isClearingHistory={isClearingHistory}
                    onRetryMessage={onRetryMessage}
                    onSelectModel={onSelectModel}
                    onOpenPricing={onOpenPricing}
                  />
                ) : isUser ? (
                  <div className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.6] text-[#F8FAFC]">
                    {msg.content}
                  </div>
                ) : msg.content ? (
                  <div>
                    <SafeMarkdown content={msg.content} />
                    {msg.isStreaming && (
                      <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#7DD3FC]">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        <span>Generating...</span>
                      </div>
                    )}
                  </div>
                ) : msg.isStreaming ? (
                  <div className="flex items-center gap-2 py-1 text-xs text-[#C8BEE8]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#42B9FF]" aria-hidden="true" />
                    <span>Thinking...</span>
                  </div>
                ) : null}

                {/* Persisted Attachment Metadata */}
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex flex-wrap gap-2">
                    {msg.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-1.5 text-[11px] text-[#E2DBFA] bg-[#0B091A] border border-white/[0.09] rounded-lg px-2.5 py-1 max-w-full"
                      >
                        <AttachmentKindIcon kind={att.kind} />
                        <span className="font-mono truncate max-w-[160px]">{att.name}</span>
                        <span className="text-[#A99FD1] tabular-nums shrink-0">{att.sizeLabel}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pending or Applied AI Change Set */}
                {msg.pendingChanges && (
                  <div className="mt-3.5 p-3.5 rounded-xl bg-[#191330] border border-[#8257FF]/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white">
                        Proposed Changes ({msg.pendingChanges.operations.length})
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          msg.pendingChanges.status === 'applied'
                            ? 'text-[#68C3FF]'
                            : msg.pendingChanges.status === 'rejected'
                              ? 'text-[#B8AEE0]'
                              : 'text-[#D5CCF0]'
                        }`}
                      >
                        {msg.pendingChanges.status === 'applied'
                          ? 'Applied'
                          : msg.pendingChanges.status === 'rejected'
                            ? 'Rejected'
                            : 'Awaiting Review'}
                      </span>
                    </div>

                    <p className="text-[11.5px] text-[#C8BEE8] leading-relaxed m-0">
                      {msg.pendingChanges.summary}
                    </p>

                    <ul className="space-y-1.5 m-0 p-0 list-none">
                      {msg.pendingChanges.operations.map((op) => (
                        <li
                          key={op.path}
                          className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#ECE8FF] py-1.5 px-2.5 rounded-lg bg-[#090818] border border-white/[0.07]"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <FileCode className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" aria-hidden="true" />
                            <span className="truncate">{op.path}</span>
                          </span>
                          <span
                            className={`text-[10px] font-semibold shrink-0 ${
                              op.action === 'delete' ? 'text-[#FCD34D]' : 'text-[#A78BFA]'
                            }`}
                          >
                            {op.action === 'delete' ? 'Delete' : 'Update'}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      aria-expanded={expandedOpsId === msg.id}
                      onClick={() => setExpandedOpsId(expandedOpsId === msg.id ? null : msg.id)}
                      className="text-[11.5px] text-[#C8BEE8] hover:text-[#7DD3FC] underline underline-offset-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                    >
                      {expandedOpsId === msg.id ? 'Hide code diff preview' : 'Inspect proposed code'}
                    </button>

                    {expandedOpsId === msg.id && (
                      <div className="space-y-2 max-h-52 overflow-y-auto">
                        {msg.pendingChanges.operations.map((op) => (
                          <div
                            key={op.path}
                            className="rounded-lg border border-white/[0.1] overflow-hidden bg-[#060612]"
                          >
                            <div className="px-2.5 py-1 bg-[#0F0C20] border-b border-white/[0.08] font-mono text-[10.5px] text-[#C8BEE8]">
                              {op.path}
                            </div>
                            <pre className="p-2.5 m-0 text-[11px] font-mono text-[#ECE8FF] overflow-x-auto max-h-36 whitespace-pre">
                              <code>
                                {op.action === 'delete' ? '// File will be deleted' : op.content}
                              </code>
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
                          className="flex-1 py-1.5 px-3 text-xs font-semibold text-white rounded-lg btn-purple-gradient focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                        >
                          Apply Changes
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectChanges(msg.id)}
                          className="py-1.5 px-3 text-xs font-medium text-[#E2DBFA] rounded-lg border border-white/15 hover:bg-white/[0.07] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                        >
                          Reject
                        </button>
                      </div>
                    )}

                    {msg.pendingChanges.status === 'applied' && onPushAppliedChanges && (
                      <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#C8BEE8] font-mono truncate">
                          {linkedRepoLabel || 'GitHub not linked'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onPushAppliedChanges(msg)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white rounded-lg bg-[#080817] border border-white/15 hover:border-[#8257FF]/55 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                        >
                          <GitBranch className="w-3 h-3 text-[#9B77FF]" aria-hidden="true" />
                          <span>Commit &amp; Push</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {!msg.pendingChanges && msg.changedFiles && msg.changedFiles.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-1">
                    <span className="block text-[11px] text-[#C8BEE8]">Modified files</span>
                    {msg.changedFiles.map((file) => (
                      <div
                        key={file}
                        className="flex items-center gap-1.5 text-[11px] font-mono text-[#68C3FF]"
                      >
                        <FileCode className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{file}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Real Usage Metadata Footer (rendered only when real metrics exist) */}
                {!isUser && !msg.isStreaming && meta.hasUsageMetrics && (
                  <div
                    aria-label="Response token and credit usage"
                    className="mt-3 pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-[#B8AEE0]"
                  >
                    <div className="flex flex-wrap items-center gap-x-1.5">
                      {meta.inputTokens !== undefined && (
                        <span>In {meta.inputTokens.toLocaleString()}</span>
                      )}
                      {meta.inputTokens !== undefined && meta.outputTokens !== undefined && (
                        <span aria-hidden="true" className="text-[#6F6699]">·</span>
                      )}
                      {meta.outputTokens !== undefined && (
                        <span>Out {meta.outputTokens.toLocaleString()}</span>
                      )}
                      {meta.inputTokens === undefined &&
                        meta.outputTokens === undefined &&
                        meta.totalTokens !== undefined && (
                          <span>{meta.totalTokens.toLocaleString()} tokens</span>
                        )}
                      {meta.isEstimated && (
                        <span className="text-[#9A90C4]">(est.)</span>
                      )}
                    </div>

                    {meta.creditsUsed !== undefined && (
                      <span>
                        {meta.creditsUsed} {meta.creditsUsed === 1 ? 'credit' : 'credits'}
                      </span>
                    )}
                  </div>
                )}
              </motion.article>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Quick Prompt Suggestions Strip (when conversation is active) */}
      {messages.length > 0 && (
        <div className="px-4 py-2 border-t border-white/[0.07] bg-[#080817]/80 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <span className="text-[11px] text-[#A99FD1] shrink-0 mr-1">Try:</span>
          {promptSuggestions.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => handlePickSuggestion(item.prompt)}
              className="text-[11px] text-[#DDD6FE] hover:text-white bg-[#17122D] border border-white/[0.08] hover:border-[#8257FF]/45 rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              {item.title}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        aria-label="Send message to AI assistant"
        className="p-3.5 border-t border-white/[0.08] bg-[#080817]/95 space-y-2.5 shrink-0"
      >
        {attachmentError && (
          <div
            role="alert"
            className="p-2.5 rounded-lg bg-[#1E1436] border border-[#C4B5FD]/35 text-[11px] text-[#F3EEFF] flex items-start justify-between gap-2"
          >
            <span className="leading-snug">{attachmentError}</span>
            <button
              type="button"
              onClick={() => setAttachmentError(null)}
              aria-label="Dismiss attachment warning"
              className="text-[#C8BEE8] hover:text-white shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Improved Attachment Previews */}
        {attachments.length > 0 && (
          <div
            aria-label="Attached files"
            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
          >
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#16112C] border border-white/[0.1] min-w-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AttachmentKindIcon kind={att.kind} />
                  <div className="min-w-0">
                    <p
                      title={att.name}
                      className="font-mono text-[11px] text-[#F3EEFF] truncate m-0 leading-tight"
                    >
                      {att.name}
                    </p>
                    <p className="text-[10px] text-[#B8AEE0] tabular-nums m-0 leading-tight">
                      {att.kind} · {att.sizeLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  aria-label={`Remove attachment ${att.name}`}
                  className="p-1 rounded text-[#C8BEE8] hover:text-white hover:bg-white/[0.08] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="pf-animated-border p-[1px] rounded-xl">
          <textarea
            ref={textareaRef}
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            placeholder={currentModeMeta.placeholder}
            aria-label="Prompt input"
            aria-describedby="pf-ai-composer-shortcut-hint"
            className="w-full px-3.5 py-2.5 text-sm rounded-[11px] bg-[#080817] text-white placeholder:text-[#A99FD1]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF] resize-none leading-relaxed block"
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#E2DBFA] hover:text-white rounded-lg border border-white/[0.12] bg-[#181230] hover:border-[#8257FF]/50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <Paperclip className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>
                Attach
                {attachments.length > 0
                  ? ` (${attachments.length}/${ATTACHMENT_LIMITS.maxCount})`
                  : ''}
              </span>
            </button>

            <select
              aria-label="Select AI model"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value as AIModelId)}
              className="bg-[#181230] border border-white/[0.12] text-white text-xs rounded-lg px-2.5 py-1.5 max-w-[156px] truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF] focus:border-[#8257FF]"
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
              aria-label="Stop AI response generation"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F3EEFF] rounded-xl bg-[#8257FF]/28 border border-[#C4B5FD]/45 hover:bg-[#8257FF]/38 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() || isClearingHistory}
              aria-label="Send message"
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <span>Send</span>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Visible Keyboard Shortcut Hint */}
        <div
          id="pf-ai-composer-shortcut-hint"
          className="flex items-center justify-between gap-2 text-[11px] text-[#A99FD1]"
        >
          <span>
            <kbd className="font-mono text-[10.5px] text-[#DDD6FE]">Enter</kbd> to send
            <span aria-hidden="true" className="mx-1.5 text-[#6F6699]">·</span>
            <kbd className="font-mono text-[10.5px] text-[#DDD6FE]">Shift+Enter</kbd> for new line
          </span>
          {activeFilePath && (
            <span className="truncate max-w-[140px] font-mono text-[10.5px] text-[#9A90C4]">
              {activeFilePath.split('/').pop()}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
