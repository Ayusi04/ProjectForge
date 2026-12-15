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
      className="flex flex-col h-full bg-[#101525]/70 backdrop-blur-xl min-h-0"
    >
      {/* Header with Mode Toggle & Clear Confirmation */}
      <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#080B14]/60 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
            <span className="text-xs font-semibold text-white whitespace-nowrap">AI Architect</span>
          </div>
          <div className="flex items-center p-0.5 rounded-lg bg-[#080B14] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => onChangeAiMode('edit')}
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors ${
                aiMode === 'edit'
                  ? 'bg-[#8B5CF6]/25 border border-[#8B5CF6]/45 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onChangeAiMode('scaffold')}
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors ${
                aiMode === 'scaffold'
                  ? 'bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Scaffold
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
                  className="text-[11px] font-medium text-rose-300 hover:text-rose-200 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-[11px] text-slate-400 hover:text-slate-200 px-1.5 py-0.5"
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
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.06] transition-colors"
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
            className="px-4 py-2 bg-gradient-to-r from-[#8B5CF6]/15 to-[#38BDF8]/10 border-b border-[#8B5CF6]/25 flex items-center justify-between gap-2 text-[11px] shrink-0"
          >
            <span className="flex items-center gap-2 text-[#38BDF8] font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Synthesizing code &amp; file diffs...</span>
            </span>
            <span className="font-mono text-[10px] text-violet-300 animate-pulse">LIVE</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unconfigured Provider Notice */}
      {!isModelConfigured && activeModelOption && (
        <div className="mx-3 mt-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-medium">{activeModelOption.providerLabel} is not configured</p>
            <p className="text-[11px] text-amber-200/80 leading-relaxed">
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
                className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-amber-400/15 border border-amber-400/30 text-amber-100 hover:bg-amber-400/25 transition-colors"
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
          <div className="p-6 rounded-2xl bg-[#080B14]/80 border border-white/[0.08] text-center space-y-2 mt-4">
            <Sparkles className="w-5 h-5 text-[#8B5CF6] mx-auto" />
            <p className="text-xs font-semibold text-white">Start building with ProjectForge AI</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Use <span className="text-[#38BDF8]">Scaffold</span> mode to generate multi-file
              projects, or <span className="text-[#8B5CF6]">Edit</span> mode to modify existing files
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
              className={`rounded-2xl p-3.5 text-sm leading-relaxed border shadow-md ${
                msg.role === 'user'
                  ? 'bg-gradient-to-br from-[#8B5CF6]/18 to-[#101525] border-[#8B5CF6]/35 text-white ml-4'
                  : 'bg-[#080B14]/80 border-white/[0.08] text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1.5">
                <span
                  className={`font-semibold truncate ${
                    msg.role === 'assistant' ? 'text-[#38BDF8]' : 'text-violet-200'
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
                        className="p-1 text-slate-400 hover:text-white rounded"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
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
                          className="p-1 text-slate-400 hover:text-white rounded"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {msg.error ? (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-medium text-rose-300">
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
                    <p className="text-[11px] text-rose-300/80">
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
                        className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#101525] border border-white/10 text-slate-200 hover:bg-white/10 transition-colors"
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
                    <span className="inline-flex items-center gap-1.5 ml-2 text-xs text-[#38BDF8]">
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
                      className="text-[11px] font-mono text-slate-300 bg-[#101525] border border-white/10 rounded-md px-2 py-0.5"
                    >
                      {att.name} ({att.sizeLabel})
                    </span>
                  ))}
                </div>
              )}

              {/* Pending or Applied AI Change Set */}
              {msg.pendingChanges && (
                <div className="mt-3 p-3 rounded-xl bg-[#101525] border border-[#8B5CF6]/25 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-white">
                      Proposed Changes ({msg.pendingChanges.operations.length})
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        msg.pendingChanges.status === 'applied'
                          ? 'text-emerald-400'
                          : msg.pendingChanges.status === 'rejected'
                            ? 'text-slate-500'
                            : 'text-[#38BDF8]'
                      }`}
                    >
                      {msg.pendingChanges.status === 'applied'
                        ? 'Applied'
                        : msg.pendingChanges.status === 'rejected'
                          ? 'Rejected'
                          : 'Awaiting Review'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-400">{msg.pendingChanges.summary}</p>

                  <ul className="space-y-1">
                    {msg.pendingChanges.operations.map((op) => (
                      <li
                        key={op.path}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-200 py-1 px-2 rounded-lg bg-[#080B14] border border-white/[0.06]"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <FileCode className="w-3 h-3 text-[#38BDF8] shrink-0" aria-hidden="true" />
                          <span className="truncate">{op.path}</span>
                        </span>
                        <span
                          className={`text-[10px] shrink-0 ${
                            op.action === 'delete' ? 'text-rose-400' : 'text-[#8B5CF6]'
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
                    className="text-[11px] text-slate-400 hover:text-[#38BDF8] underline underline-offset-2"
                  >
                    {expandedOpsId === msg.id ? 'Hide code diff preview' : 'Inspect proposed code'}
                  </button>

                  {expandedOpsId === msg.id && (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {msg.pendingChanges.operations.map((op) => (
                        <div key={op.path} className="rounded-lg border border-white/10 overflow-hidden">
                          <div className="px-2 py-1 bg-[#080B14] font-mono text-[10px] text-slate-400">
                            {op.path}
                          </div>
                          <pre className="p-2 text-[10px] font-mono text-slate-200 overflow-x-auto max-h-32 bg-[#080B14]/70">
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
                        className="py-1.5 px-3 text-xs font-medium text-slate-300 rounded-lg border border-white/10 hover:bg-white/[0.06] transition-colors"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {msg.pendingChanges.status === 'applied' && onPushAppliedChanges && (
                    <div className="pt-1 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400 font-mono truncate">
                        {linkedRepoLabel || 'GitHub not linked'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPushAppliedChanges(msg)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white rounded-lg bg-[#080B14] border border-white/10 hover:border-[#8B5CF6]/50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <GitBranch className="w-3 h-3 text-[#8B5CF6]" aria-hidden="true" />
                        <span>Commit &amp; Push</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!msg.pendingChanges && msg.changedFiles && msg.changedFiles.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-1">
                  <span className="block text-[11px] text-slate-400">Modified files</span>
                  {msg.changedFiles.map((file) => (
                    <div
                      key={file}
                      className="flex items-center gap-1.5 text-[11px] font-mono text-[#38BDF8]"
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
      <div className="px-4 py-2 border-t border-white/[0.08] space-y-1.5 shrink-0 bg-[#080B14]/70">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Prompt examples</span>
          <span className="inline-flex items-center gap-1">
            <Info className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
            <span>{aiMode === 'edit' ? 'Incremental diffs' : 'Multi-file scaffold'}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setInput(suggestion)}
              className="text-left text-[11px] text-slate-300 hover:text-white bg-[#101525] border border-white/[0.08] hover:border-[#8B5CF6]/45 rounded-lg px-2.5 py-1 transition-colors truncate max-w-full"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-white/[0.08] bg-[#080B14]/85 space-y-2.5 shrink-0"
      >
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-200 bg-[#101525] border border-white/10 rounded-md px-2 py-1"
              >
                <span className="truncate max-w-[140px]">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  aria-label={`Remove ${att.name}`}
                  className="text-slate-400 hover:text-white"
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
            className="w-full px-3 py-2.5 text-sm rounded-[11px] bg-[#080B14] text-white placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed block"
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white rounded-lg border border-white/[0.1] bg-[#101525] hover:border-[#8B5CF6]/45 transition-colors whitespace-nowrap shrink-0"
            >
              <Paperclip className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>Attach</span>
            </button>

            <select
              aria-label="Select AI model"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value as AIModelId)}
              className="bg-[#101525] border border-white/[0.1] text-white text-xs rounded-lg px-2 py-1.5 max-w-[148px] truncate focus:outline-none focus:border-[#8B5CF6]"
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
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-rose-200 rounded-xl bg-rose-500/20 border border-rose-500/45 hover:bg-rose-500/30 transition-all whitespace-nowrap shrink-0"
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
