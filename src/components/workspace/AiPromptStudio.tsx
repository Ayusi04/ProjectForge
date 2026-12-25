import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { AIModelId, AIModelOption, ProjectFramework } from '../../types';

interface AiPromptStudioProps {
  models?: AIModelOption[];
  selectedModel?: AIModelId;
  onSelectModel?: (modelId: AIModelId) => void;
  onCreateProject: () => void;
  onCreateWithPrompt?: (promptText: string, framework: ProjectFramework) => Promise<void> | void;
  compact?: boolean;
}

type ProjectTypePreset = 'SaaS Web App' | 'AI Workspace' | 'Commerce Store' | 'API & Telemetry';

const PROJECT_TYPES: ProjectTypePreset[] = [
  'SaaS Web App',
  'AI Workspace',
  'Commerce Store',
  'API & Telemetry',
];

const FRAMEWORKS: ProjectFramework[] = [
  'React + Vite',
  'Next.js App',
  'Full-Stack API',
  'Analytics UI',
];

const PROMPT_SUGGESTIONS = [
  {
    label: 'Corporate SaaS Treasury',
    type: 'SaaS Web App' as ProjectTypePreset,
    description: 'Multi-currency ledger with approval queues and Postgres schema',
    prompt:
      'Build a multi-currency corporate treasury dashboard with operating balances, pending settlements, and a clean wire transfer ledger.',
    framework: 'React + Vite' as ProjectFramework,
  },
  {
    label: 'Hardware Storefront',
    type: 'Commerce Store' as ProjectTypePreset,
    description: 'Machined compute device page with spec matrix and cart drawer',
    prompt:
      'Create a hardware product storefront with CNC aluminum spec matrix, interactive variant selector, and Stripe checkout.',
    framework: 'Next.js App' as ProjectFramework,
  },
  {
    label: 'Real-Time AI Voice Agent',
    type: 'AI Workspace' as ProjectTypePreset,
    description: 'Streaming waveform visualizer with tool calls and live logs',
    prompt:
      'Build a real-time AI audio chat workspace with animated speech frequency visualizer, conversation transcripts, and low-latency audio hooks.',
    framework: 'React + Vite' as ProjectFramework,
  },
  {
    label: 'API Observability Console',
    type: 'API & Telemetry' as ProjectTypePreset,
    description: 'Endpoint p95 latency monitor, error budgets, and incident router',
    prompt:
      'Build an API latency table sorted by p95 response time, service error budget gauges, and incident alert routing rules.',
    framework: 'Analytics UI' as ProjectFramework,
  },
];

const GENERATION_STAGES = [
  'Analyzing natural-language intent',
  'Designing component & Postgres architecture',
  'Initializing cloud IDE & live preview',
];

export function AiPromptStudio({
  models = [],
  selectedModel,
  onSelectModel,
  onCreateProject,
  onCreateWithPrompt,
  compact = false,
}: AiPromptStudioProps) {
  const [promptInput, setPromptInput] = useState('');
  const [selectedFramework, setSelectedFramework] = useState<ProjectFramework>('React + Vite');
  const [selectedProjectType, setSelectedProjectType] = useState<ProjectTypePreset>('SaaS Web App');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState(0);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handlePromptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    const trimmed = promptInput.trim();
    if (!trimmed) {
      onCreateProject();
      return;
    }

    setIsGenerating(true);
    setGenerationStage(1);
    try {
      if (onCreateWithPrompt) {
        const enrichedPrompt = `[${selectedProjectType}] ${trimmed}`;
        await onCreateWithPrompt(enrichedPrompt, selectedFramework);
      } else {
        onCreateProject();
      }
    } finally {
      setIsGenerating(false);
      setGenerationStage(0);
    }
  };

  const handleApplySuggestion = (s: (typeof PROMPT_SUGGESTIONS)[0]) => {
    setPromptInput(s.prompt);
    setSelectedFramework(s.framework);
    setSelectedProjectType(s.type);
    promptTextareaRef.current?.focus();
  };

  return (
    <div className="space-y-4">
      <div className="pf-animated-border p-[1.5px] rounded-2xl shadow-[0_18px_48px_rgba(2,5,18,0.86)]">
        <form
          onSubmit={(e) => void handlePromptSubmit(e)}
          className="relative rounded-[14.5px] bg-[linear-gradient(160deg,rgba(10,16,40,0.94)_0%,rgba(5,9,24,0.96)_100%)] p-5 sm:p-6 space-y-5 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#6EA8FF]/16">
            <div
              role="group"
              aria-label="Application preset"
              className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#040714]/90 border border-[#6EA8FF]/18"
            >
              {PROJECT_TYPES.map((type) => {
                const active = selectedProjectType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSelectedProjectType(type)}
                    className={`relative px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active ? 'text-white' : 'text-[#A9B5DC] hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="pf-studio-type-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-[#8257FF]/28 border border-[#42B9FF]/45 shadow-[0_0_12px_rgba(66,185,255,0.2)]"
                      />
                    )}
                    <span className="relative z-10">{type}</span>
                  </button>
                );
              })}
            </div>

            {models.length > 0 && selectedModel && onSelectModel && (
              <div className="flex items-center gap-2 shrink-0">
                <Cpu className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                <select
                  aria-label="AI Model Selection"
                  value={selectedModel}
                  onChange={(e) => onSelectModel(e.target.value as AIModelId)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#040714] border border-[#6EA8FF]/25 text-xs text-white focus:outline-none focus:border-[#42B9FF]"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.providerLabel})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8257FF]/25 to-[#42B9FF]/20 border border-[#42B9FF]/40 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <textarea
                ref={promptTextareaRef}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Describe what to build — e.g., 'Create a real-time analytics cockpit with Postgres storage and interactive charts'..."
                rows={compact ? 2 : 3}
                aria-label="Describe the app you want to build"
                className="w-full bg-transparent border-0 text-sm sm:text-[15px] text-white placeholder:text-[#A9B5DC]/55 focus:outline-none resize-none leading-relaxed"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void handlePromptSubmit(e);
                  }
                }}
              />
            </div>
          </div>

          <AnimatePresence>
            {isGenerating && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-xl bg-[#040714]/92 border border-[#42B9FF]/35 p-4 space-y-3 overflow-hidden"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 text-[#42B9FF] animate-spin" aria-hidden="true" />
                    <span>Synthesizing {selectedFramework} Workspace...</span>
                  </span>
                  <span className="font-mono text-[#42B9FF] tabular-nums">
                    Step {generationStage + 1} / {GENERATION_STAGES.length}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#0E1736] overflow-hidden">
                  <motion.div
                    initial={{ width: '15%' }}
                    animate={{ width: `${((generationStage + 1) / GENERATION_STAGES.length) * 100}%` }}
                    transition={{ duration: 0.28 }}
                    className="h-full rounded-full bg-gradient-to-r from-[#8257FF] to-[#42B9FF]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {GENERATION_STAGES.map((stage, idx) => {
                    const done = idx < generationStage;
                    const active = idx === generationStage;
                    return (
                      <div
                        key={stage}
                        className={`flex items-center gap-2 text-[11px] px-2.5 py-1.5 rounded-lg border ${
                          done
                            ? 'border-[#42B9FF]/35 bg-[#42B9FF]/12 text-[#42B9FF]'
                            : active
                              ? 'border-[#8257FF]/45 bg-[#8257FF]/16 text-white'
                              : 'border-[#6EA8FF]/15 bg-[#080E24] text-[#A9B5DC]/70'
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="w-3 h-3 text-[#42B9FF] shrink-0" aria-hidden="true" />
                        ) : active ? (
                          <Loader2 className="w-3 h-3 text-[#42B9FF] animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#A9B5DC]/40 shrink-0" />
                        )}
                        <span className="truncate">{stage}</span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="pt-4 border-t border-[#6EA8FF]/16 flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Target framework"
              className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#040714]/90 border border-[#6EA8FF]/18"
            >
              {FRAMEWORKS.map((fw) => {
                const active = selectedFramework === fw;
                return (
                  <button
                    key={fw}
                    type="button"
                    onClick={() => setSelectedFramework(fw)}
                    className={`relative px-3 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active ? 'text-white' : 'text-[#A9B5DC] hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="pf-studio-fw-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8257FF]/32 to-[#42B9FF]/22 border border-[#42B9FF]/45"
                      />
                    )}
                    <span className="relative z-10">{fw}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <kbd className="hidden md:inline-flex items-center px-2 py-1 rounded-md bg-[#040714] border border-[#6EA8FF]/25 text-[10px] font-mono text-[#A9B5DC]">
                Cmd + Enter
              </kbd>
              <button
                type="submit"
                disabled={isGenerating}
                className="btn-purple-gradient inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{isGenerating ? 'Generating...' : 'Generate Project'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </div>

      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {PROMPT_SUGGESTIONS.map((suggestion, idx) => (
            <motion.button
              key={suggestion.label}
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.04 + idx * 0.04 }}
              whileHover={{ y: -2 }}
              onClick={() => handleApplySuggestion(suggestion)}
              className="card-glass-purple p-4 rounded-xl text-left group flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors">
                  <span className="truncate">{suggestion.label}</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 text-[#A9B5DC] group-hover:text-[#42B9FF] group-hover:translate-x-0.5 transition-all shrink-0"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[11px] text-[#A9B5DC] line-clamp-2 leading-relaxed">
                  {suggestion.description}
                </p>
              </div>
              <div className="pt-1 text-[10px] font-mono text-[#C4B5FD]">
                {suggestion.framework}
              </div>
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
}
