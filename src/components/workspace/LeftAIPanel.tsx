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
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AIModelId, AIModelOption, ChatAttachment, ChatMessage } from '../../types';

interface LeftAIPanelProps {
  messages: ChatMessage[];
  models: AIModelOption[];
  selectedModel: AIModelId;
  aiMode: 'edit' | 'scaffold';
  isStreaming: boolean;
  onSelectModel: (modelId: AIModelId) => void;
  onChangeAiMode: (mode: 'edit' | 'scaffold') => void;
  onSendPrompt: (prompt: string, attachments: ChatAttachment[]) => void;
  onStopGeneration: () => void;
  onRegenerateMessage: (messageId: string) => void;
  onClearConversation: () => void;
  onApplyChanges: (messageId: string) => void;
  onRejectChanges: (messageId: string) => void;
  linkedRepoLabel?: string;
  onPushAppliedChanges?: (message: ChatMessage) => void;
  onOpenPricing?: () => void;
}

const PROMPT_SUGGESTIONS = [
  'Build a modern SaaS landing page with pricing, authentication and dashboard.',
  'Change the navbar to a transparent glass effect.',
  'Add a CSV export button and summary metric row to the main view.',
];

export function LeftAIPanel({
  messages,
  models,
  selectedModel,
  aiMode,
  isStreaming,
  onSelectModel,
  onChangeAiMode,
  onSendPrompt,
  onStopGeneration,
  onRegenerateMessage,
  onClearConversation,
  onApplyChanges,
  onRejectChanges,
  linkedRepoLabel,
  onPushAppliedChanges,
  onOpenPricing,
}: LeftAIPanelProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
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
    if (!input.trim() || isStreaming) return;
    onSendPrompt(input.trim(), attachments);
    setInput('');
    setAttachments([]);
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    navigator.clipboard?.writeText(msg.content);
    setCopiedId(msg.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: ChatAttachment[] = Array.from(files).map((f) => ({
      id: `att_${Date.now()}_${f.name}`,
      name: f.name,
      sizeLabel: `${Math.max(1, Math.round(f.size / 1024))} KB`,
      kind: f.name.endsWith('.sql') ? 'schema' : f.type.startsWith('image/') ? 'image' : 'spec',
    }));
    setAttachments((prev) => [...prev, ...next]);
  };

  return (
    <section
      aria-label="AI conversation panel"
      className="flex flex-col h-full bg-[#0B0B1B]/95 backdrop-blur-xl min-h-0"
    >
      {/* Header with Mode Toggle & Clear Confirmation */}
      <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#100C20]/85 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
            <span className="text-xs font-semibold text-white whitespace-nowrap">AI Architect</span>
          </div>
          <div className="flex items-center p-0.5 rounded-lg bg-[#080817] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => onChangeAiMode('edit')}
              className={`relative px-2.5 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                aiMode === 'edit' ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {aiMode === 'edit' && (
                <motion.span
                  layoutId="pf-ai-mode-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-md bg-[#8257FF]/28 border border-[#8257FF]/50"
                />
              )}
              <span className="relative z-10">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeAiMode('scaffold')}
              className={`relative px-2.5 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                aiMode === 'scaffold' ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {aiMode === 'scaffold' && (
                <motion.span
                  layoutId="pf-ai-mode-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-md bg-[#42B9FF]/22 border border-[#42B9FF]/45"
                />
              )}
              <span className="relative z-10">Scaffold</span>
            </button>
          </div>
        </div>

        {messages.length > 0 && !isStreaming && (
          <div>
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearConversation();
                    setConfirmClear(false);
                  }}
                  className="text-[11px] font-medium text-[#DDD6FE] hover:text-white px-2 py-0.5 rounded-md bg-[#8257FF]/25 border border-[#C4B5FD]/40"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-[11px] text-[#B6A8D9] hover:text-white px-1.5 py-0.5"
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

      {/* Live Generation Progress Indicator */}
      <AnimatePresence>
        {isStreaming && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 py-2 bg-gradient-to-r from-[#8257FF]/18 to-[#42B9FF]/12 border-b border-[#8257FF]/30 flex items-center justify-between gap-2 text-[11px] shrink-0"
          >
            <span className="flex items-center gap-2 text-[#42B9FF] font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Synthesizing code &amp; file diffs...</span>
            </span>
            <span className="font-mono text-[10px] text-[#C4B5FD]">STREAMING</span>
          </motion.div>
        )}
      </AnimatePresence>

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
              Use <span className="text-[#42B9FF]">Scaffold</span> mode to generate multi-file
              projects, or <span className="text-[#C4B5FD]">Edit</span> mode to modify existing files
              with reviewable diffs.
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
                <span
                  className={`font-semibold truncate ${
                    msg.role === 'assistant' ? 'text-[#42B9FF]' : 'text-[#DDD6FE]'
                  }`}
                >
                  {msg.role === 'user'
                    ? 'You'
                    : models.find((m) => m.id === msg.modelId)?.name ?? 'ProjectForge AI'}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span>{msg.timestamp}</span>
                  {msg.role === 'assistant' && !msg.isStreaming && msg.content && (
                    <>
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
                      {!isStreaming && (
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
                <div className="p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] space-y-1.5">
                  <div className="flex items-center gap-1.5 font-medium text-[#C4B5FD]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {msg.errorCode === 'PROVIDER_NOT_CONFIGURED' || msg.errorCode === 'MISSING_API_KEY'
                        ? 'Provider Not Configured'
                        : msg.errorCode === 'INSUFFICIENT_CREDITS' ||
                            msg.errorCode === 'USAGE_LIMIT_EXCEEDED' ||
                            msg.errorCode === 'PLAN_MODEL_RESTRICTED' ||
                            msg.errorCode === 'PLAN_PROVIDER_RESTRICTED'
                          ? 'Plan Quota or Tier Restriction'
                          : 'Generation Error'}
                    </span>
                  </div>
                  <p>{msg.error}</p>
                  {msg.envVarHint && (
                    <p className="text-[11px] text-[#B6A8D9]">
                      Optional integration key <span className="font-mono">{msg.envVarHint}</span> is not configured on the server.
                    </p>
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
            <span>{aiMode === 'edit' ? 'Incremental diffs' : 'Multi-file scaffold'}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SUGGESTIONS.map((suggestion) => (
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
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#DDD6FE] bg-[#211638] border border-white/10 rounded-md px-2 py-1"
              >
                <span className="truncate max-w-[140px]">{att.name}</span>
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
            placeholder={
              aiMode === 'edit'
                ? 'Request targeted edits (e.g., "Change the navbar to a transparent glass effect")...'
                : 'Describe an app to generate (e.g., "Build a modern SaaS landing page...")...'
            }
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
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach specification or schema file"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#DDD6FE] hover:text-white rounded-lg border border-white/[0.1] bg-[#211638] hover:border-[#8257FF]/45 transition-colors whitespace-nowrap shrink-0"
            >
              <Paperclip className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>Attach</span>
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
              disabled={!input.trim()}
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
