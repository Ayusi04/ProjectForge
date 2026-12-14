import { useRef, useState, type FormEvent } from 'react';
import { FileCode, Loader2, Paperclip, Send, X } from 'lucide-react';
import { AI_MODELS } from '../../data/mockData';
import type { AIModelId, ChatAttachment, ChatMessage } from '../../types';

interface LeftAIPanelProps {
  messages: ChatMessage[];
  selectedModel: AIModelId;
  isGenerating: boolean;
  onSelectModel: (modelId: AIModelId) => void;
  onSendPrompt: (prompt: string, attachments: ChatAttachment[]) => void;
}

const PROMPT_SUGGESTIONS = [
  'Update the header copy to highlight audit trails',
  'Add an export CSV action to the data table',
  'Review Postgres schema constraints for this view',
];

export function LeftAIPanel({
  messages,
  selectedModel,
  isGenerating,
  onSelectModel,
  onSendPrompt,
}: LeftAIPanelProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isGenerating) return;
    onSendPrompt(input.trim(), attachments);
    setInput('');
    setAttachments([]);
  };

  const handleAddSampleAttachment = () => {
    fileInputRef.current?.click();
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
      className="flex flex-col h-full bg-[#0C0C0F] border-r border-zinc-800/80 min-h-0"
    >
      <div className="px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-medium text-zinc-200">AI Architect</span>
        <span className="text-[11px] text-zinc-500">Frontend sandbox preview</span>
      </div>

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-lg p-3.5 text-sm leading-relaxed border ${
              msg.role === 'user'
                ? 'bg-[#16161B] border-zinc-800 text-zinc-100 ml-4'
                : 'bg-[#111114] border-zinc-800/80 text-zinc-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 mb-1.5">
              <span className="font-medium text-zinc-400">
                {msg.role === 'user'
                  ? 'You'
                  : AI_MODELS.find((m) => m.id === msg.modelId)?.name ?? 'ProjectForge AI'}
              </span>
              <span>{msg.timestamp}</span>
            </div>

            <p className="whitespace-pre-wrap text-[13px]">{msg.content}</p>

            {msg.attachments && msg.attachments.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {msg.attachments.map((att) => (
                  <span
                    key={att.id}
                    className="text-[11px] font-mono text-zinc-400 bg-[#09090B] border border-zinc-800 rounded px-2 py-0.5"
                  >
                    {att.name} ({att.sizeLabel})
                  </span>
                ))}
              </div>
            )}

            {msg.changedFiles && msg.changedFiles.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-zinc-800/80 space-y-1">
                <span className="block text-[11px] text-zinc-500">Modified files</span>
                {msg.changedFiles.map((file) => (
                  <div
                    key={file}
                    className="flex items-center gap-1.5 text-[11px] font-mono text-violet-300"
                  >
                    <FileCode className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{file}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {isGenerating && (
          <div className="rounded-lg p-3.5 bg-[#111114] border border-zinc-800/80 flex items-center gap-2.5 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 text-violet-400 animate-spin shrink-0" aria-hidden="true" />
            <span>Synthesizing workspace preview...</span>
          </div>
        )}
      </div>

      {/* Prompt Suggestions */}
      <div className="px-4 py-2.5 border-t border-zinc-800/80 space-y-1.5 shrink-0 bg-[#0A0A0D]">
        <div className="text-[11px] text-zinc-500">Suggested prompts</div>
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setInput(suggestion)}
              className="text-left text-[11px] text-zinc-300 hover:text-zinc-100 bg-[#111114] border border-zinc-800 hover:border-zinc-700 rounded-md px-2.5 py-1 transition-colors truncate max-w-full"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-3.5 border-t border-zinc-800/80 bg-[#0C0C0F] space-y-2.5 shrink-0">
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-300 bg-[#111114] border border-zinc-800 rounded px-2 py-1"
              >
                <span className="truncate max-w-[140px]">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  aria-label={`Remove ${att.name}`}
                  className="text-zinc-500 hover:text-zinc-200"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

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
          placeholder="Describe a UI change, component, or database table..."
          aria-label="Prompt input"
          className="w-full px-3 py-2.5 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 resize-none"
        />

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
              onClick={handleAddSampleAttachment}
              aria-label="Attach specification or schema file"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 rounded-md border border-zinc-800 hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Attach</span>
            </button>

            <select
              aria-label="Select model for prompt"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value as AIModelId)}
              className="bg-[#09090B] border border-zinc-800 text-zinc-300 text-xs rounded-md px-2 py-1.5 max-w-[130px] truncate focus:outline-none focus:border-violet-500"
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={!input.trim() || isGenerating}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-40 disabled:pointer-events-none transition-all whitespace-nowrap shrink-0"
          >
            <span>Send</span>
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
}
