import { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Code2,
  Cpu,
  FolderGit2,
  FolderKanban,
  Layers,
  Loader2,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  AIModelId,
  AIModelOption,
  AppRoute,
  DeploymentRecord,
  Project,
  ProjectFramework,
  UserProfile,
} from '../types';
import { ProjectCard } from '../components/ui/ProjectCard';

interface DashboardOverviewPageProps {
  user: UserProfile;
  projects: Project[];
  deployments: DeploymentRecord[];
  models?: AIModelOption[];
  selectedModel?: AIModelId;
  onSelectModel?: (modelId: AIModelId) => void;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onViewAllProjects: () => void;
  onCreateWithPrompt?: (promptText: string, framework: ProjectFramework) => Promise<void> | void;
  onDuplicateProject?: (projectId: string) => void;
  onNavigate?: (route: AppRoute) => void;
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
    description: 'Endpoint p95 latency monitor, error-budgets, and incident router',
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

export function DashboardOverviewPage({
  user,
  projects,
  deployments,
  models = [],
  selectedModel,
  onSelectModel,
  onOpenProject,
  onCreateProject,
  onViewAllProjects,
  onCreateWithPrompt,
  onDuplicateProject,
  onNavigate,
}: DashboardOverviewPageProps) {
  const [promptInput, setPromptInput] = useState('');
  const [selectedFramework, setSelectedFramework] = useState<ProjectFramework>('React + Vite');
  const [selectedProjectType, setSelectedProjectType] = useState<ProjectTypePreset>('SaaS Web App');
  const [searchQuery, setSearchQuery] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState(0);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const firstName = user.name.split(' ')[0] || 'Developer';
  const activeProjectId = projects[0]?.id ?? 'proj_ledgerflow';

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.framework.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const handlePromptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    const trimmed = promptInput.trim();
    if (!trimmed) {
      onCreateProject();
      return;
    }

    setIsGenerating(true);
    setGenerationStage(0);

    await new Promise((r) => setTimeout(r, 320));
    setGenerationStage(1);
    await new Promise((r) => setTimeout(r, 320));
    setGenerationStage(2);
    await new Promise((r) => setTimeout(r, 260));

    try {
      if (onCreateWithPrompt) {
        const enrichedPrompt = `[${selectedProjectType}] ${trimmed}`;
        await onCreateWithPrompt(enrichedPrompt, selectedFramework);
      } else {
        onCreateProject();
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplySuggestion = (s: (typeof PROMPT_SUGGESTIONS)[0]) => {
    setPromptInput(s.prompt);
    setSelectedFramework(s.framework);
    setSelectedProjectType(s.type);
    promptTextareaRef.current?.focus();
  };

  const activeProjectsCount = projects.filter(
    (p) => p.status === 'Ready' || p.status === 'Building' || p.status === 'Deployed'
  ).length;
  const deployedCount = deployments.filter((d) => d.status === 'Live').length;
  const totalFiles = projects.reduce((acc, p) => acc + p.files.length, 0);
  const totalPrompts = projects.reduce(
    (acc, p) => acc + p.messages.filter((m) => m.role === 'user').length,
    0
  );

  const overviewStats = [
    {
      label: 'Total Projects',
      value: projects.length,
      meta: `${totalFiles} workspace files`,
      icon: FolderKanban,
      accent: 'text-[#8B5CF6]',
      glow: 'from-[#8B5CF6]/20 to-transparent',
    },
    {
      label: 'Active Projects',
      value: activeProjectsCount,
      meta: 'Cloud sandboxes ready',
      icon: Layers,
      accent: 'text-[#38BDF8]',
      glow: 'from-[#38BDF8]/20 to-transparent',
    },
    {
      label: 'Deployed Projects',
      value: deployedCount,
      meta: `${deployments.length} total builds`,
      icon: Rocket,
      accent: 'text-emerald-400',
      glow: 'from-emerald-500/20 to-transparent',
    },
    {
      label: 'Recent Activity',
      value: `${totalPrompts + deployments.length}`,
      meta: `${user.plan} tier active`,
      icon: Activity,
      accent: 'text-violet-300',
      glow: 'from-violet-500/20 to-transparent',
    },
  ];

  const quickActions = [
    {
      title: 'Create with AI',
      subtitle: 'Prompt a full-stack app',
      icon: Sparkles,
      accentClass: 'bg-[#8B5CF6]/15 border-[#8B5CF6]/35 text-[#8B5CF6]',
      onClick: () => {
        promptTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        promptTextareaRef.current?.focus();
      },
    },
    {
      title: 'Open Code Editor',
      subtitle: 'Monaco IDE & terminal',
      icon: Code2,
      accentClass: 'bg-[#38BDF8]/15 border-[#38BDF8]/35 text-[#38BDF8]',
      onClick: () =>
        onNavigate?.({ name: 'builder', projectId: activeProjectId, focusPanel: 'code' }),
    },
    {
      title: 'View Deployments',
      subtitle: 'Builds, domains & env',
      icon: Rocket,
      accentClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400',
      onClick: () => onNavigate?.({ name: 'deployments', initialTab: 'history' }),
    },
    {
      title: 'Connect GitHub',
      subtitle: 'Branches & diff sync',
      icon: FolderGit2,
      accentClass: 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300',
      onClick: () => onNavigate?.({ name: 'github' }),
    },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-10 relative z-10">
      {/* Hero Section */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative rounded-3xl bg-[#101525]/70 backdrop-blur-xl border border-white/[0.08] p-6 sm:p-8 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-gradient-to-br from-[#8B5CF6]/30 to-[#38BDF8]/20 blur-3xl pointer-events-none"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-violet-200 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>ProjectForge Cloud OS · {user.plan} Workspace</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Welcome back,{' '}
              <span className="bg-gradient-to-r from-[#8B5CF6] via-violet-300 to-[#38BDF8] bg-clip-text text-transparent">
                {firstName}
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
              Architect full-stack web apps in natural language, refine code inside a live cloud IDE,
              and ship production edge deployments in one unified environment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Project</span>
            </button>
          </div>
        </div>
      </motion.section>

      {/* AI Builder Centerpiece */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        aria-label="AI Builder workspace"
        className="space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#8B5CF6]" />
              <span>AI Builder Studio</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Describe your application, choose your model and stack, and generate a complete workspace.
            </p>
          </div>
        </div>

        {/* Animated Gradient Border Container */}
        <div className="pf-animated-border p-[1.5px] rounded-2xl shadow-[0_0_50px_rgba(139,92,246,0.2)]">
          <form
            onSubmit={(e) => void handlePromptSubmit(e)}
            className="relative rounded-[14.5px] bg-[#080B14]/95 backdrop-blur-2xl p-5 sm:p-6 space-y-5 overflow-hidden"
          >
            {/* Top Controls: Model + Project Type */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                  Type:
                </span>
                {PROJECT_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSelectedProjectType(type)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                      selectedProjectType === type
                        ? 'bg-[#8B5CF6]/25 border border-[#8B5CF6]/50 text-white shadow-[0_0_12px_rgba(139,92,246,0.25)]'
                        : 'bg-[#101525] border border-white/[0.06] text-slate-400 hover:text-white'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              {models.length > 0 && selectedModel && onSelectModel && (
                <div className="flex items-center gap-2">
                  <Cpu className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <select
                    aria-label="AI Model Selection"
                    value={selectedModel}
                    onChange={(e) => onSelectModel(e.target.value as AIModelId)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#101525] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-[#38BDF8]"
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

            {/* Prompt Input */}
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8B5CF6]/25 to-[#38BDF8]/20 border border-[#8B5CF6]/40 flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4 text-[#38BDF8]" />
              </div>
              <div className="flex-1 min-w-0">
                <textarea
                  ref={promptTextareaRef}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Describe your product idea — e.g., 'Create a real-time crypto analytics cockpit with streaming order book, Postgres portfolio storage, and dark neon charts'..."
                  rows={3}
                  aria-label="Describe the app you want to build"
                  className="w-full bg-transparent border-0 text-sm sm:text-base text-white placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void handlePromptSubmit(e);
                    }
                  }}
                />
              </div>
            </div>

            {/* Generation Progress Interface */}
            <AnimatePresence>
              {isGenerating && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="rounded-xl bg-[#101525]/95 border border-[#38BDF8]/35 p-4 space-y-3 overflow-hidden"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 text-[#38BDF8] animate-spin" />
                      <span>Synthesizing {selectedFramework} Workspace...</span>
                    </span>
                    <span className="font-mono text-[#38BDF8] tabular-nums">
                      Step {generationStage + 1} / {GENERATION_STAGES.length}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#080B14] overflow-hidden">
                    <motion.div
                      initial={{ width: '15%' }}
                      animate={{ width: `${((generationStage + 1) / GENERATION_STAGES.length) * 100}%` }}
                      transition={{ duration: 0.3 }}
                      className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#38BDF8]"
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
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : active
                                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-white'
                                : 'border-white/[0.05] bg-[#080B14]/60 text-slate-500'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                active ? 'bg-[#38BDF8] animate-pulse' : 'bg-slate-600'
                              }`}
                            />
                          )}
                          <span className="truncate">{stage}</span>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Footer Bar: Framework Selection & Submit CTA */}
            <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#101525] border border-white/[0.07]">
                {FRAMEWORKS.map((fw) => (
                  <button
                    key={fw}
                    type="button"
                    onClick={() => setSelectedFramework(fw)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-medium transition-all ${
                      selectedFramework === fw
                        ? 'bg-gradient-to-r from-[#8B5CF6]/30 to-[#38BDF8]/25 border border-[#8B5CF6]/50 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {fw}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 ml-auto">
                <span className="text-[11px] text-slate-500 font-mono hidden md:inline">
                  Cmd + Enter
                </span>
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="btn-purple-gradient inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isGenerating ? 'Generating...' : 'Generate Project'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Suggested Prompt Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {PROMPT_SUGGESTIONS.map((suggestion, idx) => (
            <motion.button
              key={suggestion.label}
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.08 + idx * 0.04 }}
              whileHover={{ y: -3 }}
              onClick={() => handleApplySuggestion(suggestion)}
              className="card-glass-purple p-4 rounded-xl text-left group space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white group-hover:text-[#38BDF8] transition-colors">
                <span className="truncate">{suggestion.label}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#38BDF8] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
              <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                {suggestion.description}
              </p>
              <div className="pt-1 flex items-center gap-1.5 text-[10px] font-mono text-violet-300/90">
                <span>{suggestion.framework}</span>
              </div>
            </motion.button>
          ))}
        </div>
      </motion.section>

      {/* Project Overview Statistics */}
      <section aria-label="Project overview statistics" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-400">
            Project Overview
          </h2>
          <span className="text-xs text-slate-400 font-mono">{user.plan} Cloud Environment</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {overviewStats.map((stat, idx) => {
            const Icon = stat.icon;
            return (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.1 + idx * 0.05 }}
                whileHover={{ y: -2 }}
                className="card-glass-purple p-4 rounded-2xl relative overflow-hidden"
              >
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 bg-gradient-to-br ${stat.glow} opacity-60 pointer-events-none`}
                />
                <div className="relative z-10 flex items-center justify-between">
                  <span className="text-xs text-slate-400">{stat.label}</span>
                  <Icon className={`w-4 h-4 ${stat.accent}`} />
                </div>
                <div className="relative z-10 mt-2 font-display text-2xl font-bold text-white tabular-nums">
                  {stat.value}
                </div>
                <div className="relative z-10 mt-1 text-[11px] text-slate-400">{stat.meta}</div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions" className="space-y-3">
        <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-400">
          Quick Actions
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {quickActions.map((action, idx) => {
            const Icon = action.icon;
            return (
              <motion.button
                key={action.title}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.12 + idx * 0.04 }}
                whileHover={{ y: -2 }}
                onClick={action.onClick}
                className="card-glass-purple p-4 rounded-2xl flex items-center gap-3.5 text-left group"
              >
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${action.accentClass}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white group-hover:text-[#38BDF8] transition-colors truncate">
                    {action.title}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{action.subtitle}</div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-bold text-white">Recent Projects</h2>
            <button
              type="button"
              onClick={onViewAllProjects}
              className="text-xs font-semibold text-[#8B5CF6] hover:text-[#38BDF8] transition-colors"
            >
              View all ({projects.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by name..."
              aria-label="Search recent projects"
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl bg-[#101525] border border-white/[0.1] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6] transition-colors"
            />
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="card-glass-purple p-12 rounded-2xl text-center space-y-3">
            <p className="text-sm text-white font-semibold">No matching projects found</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Reset your search query or describe a new app above to generate your next workspace.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 text-xs font-semibold text-white rounded-xl border border-[#8B5CF6]/35 bg-[#080B14] hover:bg-[#8B5CF6]/20 transition-colors"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpenProject={onOpenProject}
                onNavigateToGitHub={() => onNavigate?.({ name: 'github' })}
                onNavigateToDatabase={() => onNavigate?.({ name: 'database' })}
                onNavigateToDeployments={() => onNavigate?.({ name: 'deployments', initialTab: 'history' })}
                onDuplicateProject={onDuplicateProject}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
