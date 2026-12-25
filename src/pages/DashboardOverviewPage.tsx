import { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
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
  TerminalSquare,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type {
  AIModelId,
  AIModelOption,
  AppRoute,
  DeploymentRecord,
  LocalMigrationCandidate,
  Project,
  ProjectFramework,
  UserProfile,
} from '../types';
import { ProjectCard } from '../components/ui/ProjectCard';
import {
  DeleteProjectModal,
  LocalMigrationBanner,
  RenameProjectModal,
} from '../components/ui/ProjectActionsModals';
import { StatusBadge } from '../components/ui/StatusBadge';
import { OrbitalCommandViewport } from '../components/space/OrbitalCommandViewport';

interface DashboardOverviewPageProps {
  user: UserProfile;
  projects: Project[];
  projectsLoading?: boolean;
  projectsError?: string | null;
  onRetryLoad?: () => void;
  deployments: DeploymentRecord[];
  models?: AIModelOption[];
  selectedModel?: AIModelId;
  onSelectModel?: (modelId: AIModelId) => void;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onViewAllProjects: () => void;
  onCreateWithPrompt?: (promptText: string, framework: ProjectFramework) => Promise<void> | void;
  onDuplicateProject?: (projectId: string) => Promise<{ ok: boolean; error?: string } | void> | void;
  onUpdateProject?: (
    projectId: string,
    patch: { name: string; description: string; framework: ProjectFramework }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteProject?: (projectId: string) => Promise<{ ok: boolean; error?: string }>;
  localImportCandidates?: LocalMigrationCandidate[];
  isImportingLocal?: boolean;
  importLocalResult?: { importedCount: number; skippedCount: number; error?: string } | null;
  localImportDismissed?: boolean;
  onImportLocalProjects?: (localIds?: string[]) => Promise<unknown>;
  onDismissLocalImport?: () => void;
  onNavigate?: (route: AppRoute) => void;
}

type ProjectTypePreset = 'SaaS Web App' | 'AI Workspace' | 'Commerce Store' | 'API & Telemetry';
type ChartRange = '7D' | '14D' | '30D';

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

interface ChartPoint {
  label: string;
  aiRuns: number;
  builds: number;
}

function buildSmoothPath(coords: { x: number; y: number }[]): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function DashboardOverviewPage({
  user,
  projects,
  projectsLoading = false,
  projectsError = null,
  onRetryLoad,
  deployments,
  models = [],
  selectedModel,
  onSelectModel,
  onOpenProject,
  onCreateProject,
  onViewAllProjects,
  onCreateWithPrompt,
  onDuplicateProject,
  onUpdateProject,
  onDeleteProject,
  localImportCandidates = [],
  isImportingLocal = false,
  importLocalResult = null,
  localImportDismissed = false,
  onImportLocalProjects,
  onDismissLocalImport,
  onNavigate,
}: DashboardOverviewPageProps) {
  const [promptInput, setPromptInput] = useState('');
  const [selectedFramework, setSelectedFramework] = useState<ProjectFramework>('React + Vite');
  const [selectedProjectType, setSelectedProjectType] = useState<ProjectTypePreset>('SaaS Web App');
  const [searchQuery, setSearchQuery] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState(0);
  const [chartRange, setChartRange] = useState<ChartRange>('7D');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const firstName = user.name.split(' ')[0] || 'Developer';
  const activeProjectId = projects[0]?.id ?? '';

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

  const activeProjectsCount = projects.filter(
    (p) => p.status === 'Ready' || p.status === 'Building' || p.status === 'Deployed'
  ).length;
  const liveDeploymentsCount = deployments.filter((d) => d.status === 'Live').length;
  const totalFiles = projects.reduce(
    (acc, p) => acc + (typeof p.fileCount === 'number' ? p.fileCount : p.files.length),
    0
  );
  const totalPrompts = projects.reduce(
    (acc, p) =>
      acc +
      (typeof p.promptCount === 'number'
        ? p.promptCount
        : p.messages.filter((m) => m.role === 'user').length),
    0
  );

  const deploySuccessRate =
    deployments.length > 0
      ? Math.round((liveDeploymentsCount / deployments.length) * 100)
      : 0;

  const chartData = useMemo<ChartPoint[]>(() => {
    const bucketCount = 7;
    const now = Date.now();
    const spanDays = chartRange === '7D' ? 7 : chartRange === '14D' ? 14 : 30;
    const bucketMs = (spanDays * 24 * 60 * 60 * 1000) / bucketCount;
    const labels =
      chartRange === '7D'
        ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Today']
        : chartRange === '14D'
          ? ['D1', 'D3', 'D5', 'D7', 'D9', 'D11', 'Now']
          : ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'Now'];

    const buckets: ChartPoint[] = labels.map((label) => ({
      label,
      aiRuns: 0,
      builds: 0,
    }));

    const placeInBucket = (iso?: string): number => {
      if (!iso) return bucketCount - 1;
      const parsed = Date.parse(iso);
      if (Number.isNaN(parsed)) return bucketCount - 1;
      const ageMs = Math.max(0, now - parsed);
      const offsetFromEnd = Math.floor(ageMs / bucketMs);
      if (offsetFromEnd >= bucketCount) return -1;
      return bucketCount - 1 - offsetFromEnd;
    };

    for (const proj of projects) {
      const idx = placeInBucket(proj.updatedAtIso);
      if (idx >= 0) {
        const promptWeight =
          typeof proj.promptCount === 'number'
            ? proj.promptCount
            : proj.messages.filter((m) => m.role === 'user').length;
        buckets[idx].aiRuns += Math.max(1, promptWeight);
      }
    }

    for (const dep of deployments) {
      const idx = placeInBucket(dep.createdAt);
      if (idx >= 0) {
        buckets[idx].builds += 1;
      }
    }

    return buckets;
  }, [chartRange, projects, deployments]);

  const chartGeometry = useMemo(() => {
    const W = 620;
    const H = 200;
    const padX = 28;
    const padTop = 22;
    const padBot = 28;
    const plotW = W - padX * 2;
    const plotH = H - padTop - padBot;

    const maxVal =
      Math.max(10, ...chartData.map((d) => Math.max(d.aiRuns, d.builds))) * 1.12;

    const aiCoords = chartData.map((d, i) => ({
      x: padX + (i / Math.max(1, chartData.length - 1)) * plotW,
      y: padTop + plotH - (d.aiRuns / maxVal) * plotH,
    }));

    const buildCoords = chartData.map((d, i) => ({
      x: padX + (i / Math.max(1, chartData.length - 1)) * plotW,
      y: padTop + plotH - (d.builds / maxVal) * plotH,
    }));

    const aiPath = buildSmoothPath(aiCoords);
    const buildPath = buildSmoothPath(buildCoords);
    const baselineY = padTop + plotH;
    const aiArea =
      aiCoords.length > 0
        ? `${aiPath} L ${aiCoords[aiCoords.length - 1].x} ${baselineY} L ${aiCoords[0].x} ${baselineY} Z`
        : '';
    const buildArea =
      buildCoords.length > 0
        ? `${buildPath} L ${buildCoords[buildCoords.length - 1].x} ${baselineY} L ${buildCoords[0].x} ${baselineY} Z`
        : '';

    return {
      W,
      H,
      padX,
      padTop,
      padBot,
      baselineY,
      aiCoords,
      buildCoords,
      aiPath,
      buildPath,
      aiArea,
      buildArea,
    };
  }, [chartData]);

  const usageMetrics = useMemo(() => {
    const filePct = totalFiles > 0 ? Math.min(100, Math.round((totalFiles / 60) * 100)) : 0;
    const computePct =
      activeProjectsCount > 0 ? Math.min(100, Math.round((activeProjectsCount / 8) * 100)) : 0;
    const aiPct = totalPrompts > 0 ? Math.min(100, Math.round((totalPrompts / 60) * 100)) : 0;
    return [
      {
        label: 'Active Workspaces',
        valueText: `${activeProjectsCount} / 8 active`,
        pct: computePct,
      },
      {
        label: 'AI Generation Prompts',
        valueText: `${totalPrompts} / 60 prompts`,
        pct: aiPct,
      },
      {
        label: 'Workspace Source Footprint',
        valueText: `${totalFiles} ${totalFiles === 1 ? 'file' : 'files'} indexed`,
        pct: filePct,
      },
    ];
  }, [totalFiles, activeProjectsCount, totalPrompts]);

  const recentActivity = useMemo(() => {
    const deployItems = deployments.slice(0, 3).map((d) => ({
      id: `act_dep_${d.id}`,
      title: `Deployed ${d.projectName}`,
      meta: `${d.environment} · ${d.commitSha} · ${d.duration}`,
      timestamp: d.createdAt,
      status: d.status,
      onClick: () => onNavigate?.({ name: 'deployments', initialTab: 'history' }),
    }));

    const projectItems = projects.slice(0, 3).map((p) => {
      const count = typeof p.fileCount === 'number' ? p.fileCount : p.files.length;
      return {
        id: `act_proj_${p.id}`,
        title: `Updated ${p.name}`,
        meta: `${p.framework} · ${count} workspace ${count === 1 ? 'file' : 'files'}`,
        timestamp: p.updatedAt,
        status: p.status,
        onClick: () => onOpenProject(p.id),
      };
    });

    return [...deployItems, ...projectItems].slice(0, 5);
  }, [deployments, projects, onNavigate, onOpenProject]);

  const overviewStats = [
    {
      label: 'Total Projects',
      value: projects.length,
      meta: `${totalFiles} workspace ${totalFiles === 1 ? 'file' : 'files'}`,
      trend: projects.length > 0 ? 'Synced' : 'Empty',
      icon: FolderKanban,
      accent: 'text-[#8257FF]',
      glow: 'from-[#8257FF]/18 to-transparent',
    },
    {
      label: 'Active Sandboxes',
      value: activeProjectsCount,
      meta: activeProjectsCount > 0 ? 'Cloud runtimes ready' : 'No active sandboxes',
      trend: activeProjectsCount > 0 ? 'Online' : 'Idle',
      icon: Layers,
      accent: 'text-[#42B9FF]',
      glow: 'from-[#42B9FF]/18 to-transparent',
    },
    {
      label: 'Deployments',
      value: deployments.length,
      meta: `${liveDeploymentsCount} live on edge`,
      trend: deployments.length > 0 ? `${deploySuccessRate}% healthy` : 'No deploys yet',
      icon: Rocket,
      accent: 'text-[#42B9FF]',
      glow: 'from-[#42B9FF]/14 to-transparent',
    },
    {
      label: 'AI Iterations',
      value: totalPrompts,
      meta: `${user.plan} plan active`,
      trend: totalPrompts > 0 ? 'Activity log' : 'Ready',
      icon: Activity,
      accent: 'text-[#C4B5FD]',
      glow: 'from-[#8257FF]/16 to-transparent',
    },
  ];

  const quickActions = [
    {
      title: 'Generate with AI',
      subtitle: 'Prompt a full-stack app',
      icon: Sparkles,
      accentClass: 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#C4B5FD]',
      onClick: () => {
        promptTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        promptTextareaRef.current?.focus();
      },
    },
    {
      title: 'Open Code IDE',
      subtitle: 'Monaco editor & shell',
      icon: Code2,
      accentClass: 'bg-[#42B9FF]/14 border-[#42B9FF]/35 text-[#42B9FF]',
      onClick: () =>
        activeProjectId
          ? onNavigate?.({ name: 'builder', projectId: activeProjectId, focusPanel: 'code' })
          : onCreateProject(),
    },
    {
      title: 'Edge Deployments',
      subtitle: 'Builds, domains & env',
      icon: Rocket,
      accentClass: 'bg-[#42B9FF]/14 border-[#42B9FF]/30 text-[#42B9FF]',
      onClick: () => onNavigate?.({ name: 'deployments', initialTab: 'history' }),
    },
    {
      title: 'GitHub Sync',
      subtitle: 'Branches & diff review',
      icon: FolderGit2,
      accentClass: 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#C4B5FD]',
      onClick: () => onNavigate?.({ name: 'github' }),
    },
  ];

  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - deploySuccessRate / 100);

  return (
    <div className="max-w-6xl mx-auto space-y-7 relative z-10">
      {/* 1. Hero Header */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="relative rounded-2xl pf-panel p-6 sm:p-8 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute -top-28 -right-20 w-80 h-80 rounded-full bg-gradient-to-br from-[#8257FF]/22 to-[#42B9FF]/14 blur-3xl pointer-events-none"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#B6A8D9]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#42B9FF]">
                <TerminalSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{user.plan} Workspace</span>
              </span>
              <span aria-hidden="true" className="text-[#8257FF]/50">
                ·
              </span>
              <span className="tabular-nums">
                {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              </span>
              <span aria-hidden="true" className="text-[#8257FF]/50">
                ·
              </span>
              <span className="tabular-nums">{liveDeploymentsCount} live on edge</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Welcome back,{' '}
              <span className="bg-gradient-to-r from-[#EDE9FE] via-[#C4B5FD] to-[#42B9FF] bg-clip-text text-transparent">
                {firstName}
              </span>
            </h1>

            <p className="text-sm text-[#B6A8D9] max-w-2xl leading-relaxed">
              Prompt full-stack architectures, inspect generated TypeScript in the cloud IDE, and ship
              production builds with deterministic GitHub and Postgres sync.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeProjectId && (
              <button
                type="button"
                onClick={() => onOpenProject(activeProjectId)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#DDD6FE] rounded-xl bg-[#080817]/80 border border-[#8257FF]/25 hover:border-[#42B9FF]/50 hover:text-white transition-all whitespace-nowrap shrink-0"
              >
                <Code2 className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                <span>Resume IDE</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-2 px-4.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </div>
      </motion.section>

      {onImportLocalProjects && (
        <LocalMigrationBanner
          candidates={localImportCandidates}
          isImporting={isImportingLocal}
          importResult={importLocalResult}
          dismissed={localImportDismissed}
          onImport={onImportLocalProjects}
          onDismiss={onDismissLocalImport}
        />
      )}

      {projectsError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#EDE9FE] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0" aria-hidden="true" />
            <span className="truncate">{projectsError}</span>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="px-3 py-1.5 rounded-lg bg-[#080817] border border-[#8257FF]/35 text-white hover:border-[#42B9FF] shrink-0 whitespace-nowrap"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* 1.5. Interactive 3D Orbital Command Center (Real user projects & deployments) */}
      <OrbitalCommandViewport
        projects={projects}
        liveDeploymentsCount={liveDeploymentsCount}
        totalDeploymentsCount={deployments.length}
        onOpenProject={onOpenProject}
        onCreateProject={onCreateProject}
      />

      {/* 2. Overview Stat Strip */}
      <section aria-label="Workspace metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {overviewStats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.04 + idx * 0.04 }}
              whileHover={{ y: -2 }}
              className="card-glass-purple p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between min-h-[120px]"
            >
              <div
                aria-hidden="true"
                className={`absolute inset-0 bg-gradient-to-br ${stat.glow} opacity-60 pointer-events-none`}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#B6A8D9]">{stat.label}</span>
                <div className="w-8 h-8 rounded-lg bg-[#080817]/80 border border-[#8257FF]/22 flex items-center justify-center shrink-0">
                  <Icon className={`w-4 h-4 ${stat.accent}`} aria-hidden="true" />
                </div>
              </div>
              <div className="relative z-10 mt-3 flex items-baseline justify-between gap-2">
                <span className="font-display text-3xl font-bold text-white tabular-nums tracking-tight">
                  {stat.value}
                </span>
                <span className="text-[11px] font-mono text-[#42B9FF]">{stat.trend}</span>
              </div>
              <div className="relative z-10 mt-1 text-[11px] text-[#B6A8D9]/85">{stat.meta}</div>
            </motion.div>
          );
        })}
      </section>

      {/* 3. AI Builder Studio Centerpiece */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
        aria-label="AI Builder Studio"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#8257FF]" aria-hidden="true" />
              <span>AI Prompt Studio</span>
            </h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              Describe your application, choose a model and stack, and initialize a runnable cloud workspace.
            </p>
          </div>
        </div>

        <div className="pf-animated-border p-[1.5px] rounded-2xl shadow-[0_18px_48px_rgba(2,5,18,0.86)]">
          <form
            onSubmit={(e) => void handlePromptSubmit(e)}
            className="relative rounded-[14.5px] bg-[linear-gradient(160deg,rgba(10,16,40,0.94)_0%,rgba(5,9,24,0.96)_100%)] p-5 sm:p-6 space-y-5 overflow-hidden"
          >
            {/* Segmented Project Type + Model Picker */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#8257FF]/15">
              <div
                role="group"
                aria-label="Application preset"
                className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#080817]/85 border border-[#8257FF]/18"
              >
                {PROJECT_TYPES.map((type) => {
                  const active = selectedProjectType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setSelectedProjectType(type)}
                      className={`relative px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="pf-studio-type-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-[#8257FF]/28 border border-[#8257FF]/55 shadow-[0_0_12px_rgba(130,87,255,0.22)]"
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
                    className="px-2.5 py-1.5 rounded-lg bg-[#080817] border border-[#8257FF]/25 text-xs text-white focus:outline-none focus:border-[#42B9FF]"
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

            {/* Prompt Composer */}
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8257FF]/25 to-[#42B9FF]/20 border border-[#8257FF]/40 flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <textarea
                  ref={promptTextareaRef}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Describe what to build — e.g., 'Create a real-time analytics cockpit with Postgres storage and smooth violet-cyan telemetry charts'..."
                  rows={3}
                  aria-label="Describe the app you want to build"
                  className="w-full bg-transparent border-0 text-sm sm:text-[15px] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none resize-none leading-relaxed"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void handlePromptSubmit(e);
                    }
                  }}
                />
              </div>
            </div>

            {/* Synthesis Progress */}
            <AnimatePresence>
              {isGenerating && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="rounded-xl bg-[#080817]/90 border border-[#42B9FF]/35 p-4 space-y-3 overflow-hidden"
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
                  <div className="h-1.5 w-full rounded-full bg-[#1A1432] overflow-hidden">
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
                                : 'border-[#8257FF]/15 bg-[#100C20] text-[#B6A8D9]/70'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-3 h-3 text-[#42B9FF] shrink-0" aria-hidden="true" />
                          ) : active ? (
                            <Loader2 className="w-3 h-3 text-[#42B9FF] animate-spin shrink-0" aria-hidden="true" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#B6A8D9]/40 shrink-0" />
                          )}
                          <span className="truncate">{stage}</span>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Footer: Framework Switcher + Generate CTA */}
            <div className="pt-4 border-t border-[#8257FF]/15 flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Target framework"
                className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#080817]/85 border border-[#8257FF]/18"
              >
                {FRAMEWORKS.map((fw) => {
                  const active = selectedFramework === fw;
                  return (
                    <button
                      key={fw}
                      type="button"
                      onClick={() => setSelectedFramework(fw)}
                      className={`relative px-3 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="pf-studio-fw-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8257FF]/32 to-[#42B9FF]/22 border border-[#8257FF]/55"
                        />
                      )}
                      <span className="relative z-10">{fw}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3 ml-auto">
                <kbd className="hidden md:inline-flex items-center px-2 py-1 rounded-md bg-[#080817] border border-[#8257FF]/25 text-[10px] font-mono text-[#B6A8D9]">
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

        {/* Starter Prompts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {PROMPT_SUGGESTIONS.map((suggestion, idx) => (
            <motion.button
              key={suggestion.label}
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: 0.06 + idx * 0.04 }}
              whileHover={{ y: -2 }}
              onClick={() => handleApplySuggestion(suggestion)}
              className="card-glass-purple p-4 rounded-xl text-left group flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors">
                  <span className="truncate">{suggestion.label}</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 text-[#B6A8D9] group-hover:text-[#42B9FF] group-hover:translate-x-0.5 transition-all shrink-0"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[11px] text-[#B6A8D9] line-clamp-2 leading-relaxed">
                  {suggestion.description}
                </p>
              </div>
              <div className="pt-1 text-[10px] font-mono text-[#C4B5FD]">
                {suggestion.framework}
              </div>
            </motion.button>
          ))}
        </div>
      </motion.section>

      {/* 4. Analytics & Telemetry Grid */}
      <section aria-label="Workspace analytics" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.1 }}
          className="lg:col-span-8 card-glass-purple rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
                <span>Project Activity &amp; Build Velocity</span>
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-[#B6A8D9]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#8257FF]" aria-hidden="true" />
                  <span>AI &amp; Code Runs</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#42B9FF]" aria-hidden="true" />
                  <span>Cloud Deployments</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080817]/85 border border-[#8257FF]/20">
              {(['7D', '14D', '30D'] as ChartRange[]).map((range) => {
                const active = chartRange === range;
                return (
                  <button
                    key={range}
                    type="button"
                    onClick={() => {
                      setChartRange(range);
                      setHoveredIdx(null);
                    }}
                    className={`relative px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="pf-chart-range-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-[#8257FF] shadow-[0_0_14px_rgba(130,87,255,0.4)]"
                      />
                    )}
                    <span className="relative z-10">{range}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative w-full h-52 select-none">
            <svg
              viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
              className="w-full h-full overflow-visible"
              role="img"
              aria-label="Animated line chart of AI activity and cloud builds"
            >
              <defs>
                <linearGradient id="pf-chart-area-purple" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8257FF" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#8257FF" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="pf-chart-area-blue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#42B9FF" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#42B9FF" stopOpacity="0" />
                </linearGradient>
              </defs>

              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y =
                  chartGeometry.padTop +
                  (chartGeometry.baselineY - chartGeometry.padTop) * ratio;
                return (
                  <line
                    key={ratio}
                    x1={chartGeometry.padX}
                    y1={y}
                    x2={chartGeometry.W - chartGeometry.padX}
                    y2={y}
                    stroke="rgba(182, 168, 217, 0.1)"
                    strokeDasharray="4 4"
                  />
                );
              })}

              <motion.path
                key={`area-ai-${chartRange}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.55 }}
                d={chartGeometry.aiArea}
                fill="url(#pf-chart-area-purple)"
              />
              <motion.path
                key={`area-build-${chartRange}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.55, delay: 0.08 }}
                d={chartGeometry.buildArea}
                fill="url(#pf-chart-area-blue)"
              />

              <motion.path
                key={`line-ai-${chartRange}`}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                d={chartGeometry.aiPath}
                fill="none"
                stroke="#8257FF"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <motion.path
                key={`line-build-${chartRange}`}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                d={chartGeometry.buildPath}
                fill="none"
                stroke="#42B9FF"
                strokeWidth="2.25"
                strokeLinecap="round"
              />

              {hoveredIdx !== null && chartGeometry.aiCoords[hoveredIdx] && (
                <line
                  x1={chartGeometry.aiCoords[hoveredIdx].x}
                  y1={chartGeometry.padTop}
                  x2={chartGeometry.aiCoords[hoveredIdx].x}
                  y2={chartGeometry.baselineY}
                  stroke="rgba(196, 181, 253, 0.3)"
                  strokeDasharray="3 3"
                />
              )}

              {chartData.map((d, i) => {
                const aiPt = chartGeometry.aiCoords[i];
                const bPt = chartGeometry.buildCoords[i];
                const isHovered = hoveredIdx === i;
                return (
                  <g key={d.label}>
                    <text
                      x={aiPt.x}
                      y={chartGeometry.H - 6}
                      textAnchor="middle"
                      fill={isHovered ? '#FFFFFF' : '#B6A8D9'}
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {d.label}
                    </text>

                    <circle
                      cx={aiPt.x}
                      cy={aiPt.y}
                      r={isHovered ? 5.5 : 3.5}
                      fill="#080817"
                      stroke="#8257FF"
                      strokeWidth="2.25"
                    />
                    <circle
                      cx={bPt.x}
                      cy={bPt.y}
                      r={isHovered ? 5 : 3}
                      fill="#080817"
                      stroke="#42B9FF"
                      strokeWidth="2"
                    />

                    <rect
                      x={aiPt.x - 28}
                      y={chartGeometry.padTop}
                      width="56"
                      height={chartGeometry.baselineY - chartGeometry.padTop + 20}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>

            <AnimatePresence>
              {hoveredIdx !== null && chartData[hoveredIdx] && chartGeometry.aiCoords[hoveredIdx] && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  style={{
                    left: `${Math.min(78, Math.max(6, (chartGeometry.aiCoords[hoveredIdx].x / chartGeometry.W) * 100))}%`,
                  }}
                  className="absolute top-1 pointer-events-none rounded-xl bg-[#080817]/95 border border-[#8257FF]/40 px-3 py-2 shadow-xl text-[11px] space-y-1 z-20"
                >
                  <div className="font-mono font-semibold text-white">
                    {chartData[hoveredIdx].label} Telemetry
                  </div>
                  <div className="flex items-center justify-between gap-4 text-[#C4B5FD] tabular-nums">
                    <span>AI Runs:</span>
                    <span className="font-mono font-semibold text-white">
                      {chartData[hoveredIdx].aiRuns}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-[#42B9FF] tabular-nums">
                    <span>Deployments:</span>
                    <span className="font-mono font-semibold text-white">
                      {chartData[hoveredIdx].builds}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.14 }}
          className="lg:col-span-4 card-glass-purple rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#8257FF]" aria-hidden="true" />
              <span>Deployment &amp; Usage</span>
            </h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">Edge health &amp; workspace quotas</p>
          </div>

          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#080817]/75 border border-[#8257FF]/20">
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
                <defs>
                  <linearGradient id="pf-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#8257FF" />
                    <stop offset="100%" stopColor="#42B9FF" />
                  </linearGradient>
                </defs>
                <circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(130, 87, 255, 0.16)"
                  strokeWidth="7"
                />
                <motion.circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#pf-ring-grad)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-lg font-bold text-white tabular-nums">
                  {deployments.length > 0 ? `${deploySuccessRate}%` : '—'}
                </span>
                <span className="text-[10px] text-[#B6A8D9]">
                  {deployments.length > 0 ? 'Healthy' : 'No deploys'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-semibold text-white">Edge Build Pipeline</div>
              <div className="text-[11px] text-[#B6A8D9] tabular-nums">
                {liveDeploymentsCount} of {deployments.length} builds live
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.({ name: 'deployments', initialTab: 'history' })}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#42B9FF] hover:text-white transition-colors"
              >
                <span>Inspect logs</span>
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            {usageMetrics.map((metric, idx) => (
              <div key={metric.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#DCD4F5]">{metric.label}</span>
                  <span className="font-mono text-[11px] text-[#B6A8D9] tabular-nums">
                    {metric.valueText}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#080817] border border-[#8257FF]/15 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${metric.pct}%` }}
                    transition={{ duration: 0.7, delay: 0.1 + idx * 0.08, ease: [0.16, 1, 0.3, 1] }}
                    className="h-full rounded-full bg-gradient-to-r from-[#8257FF] to-[#42B9FF]"
                  />
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* 5. Recent Activity & Quick Actions */}
      <section aria-label="Recent activity and quick actions" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-glass-purple rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#8257FF]/15 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
              <span>Recent Activity</span>
            </h2>
            <span className="text-[11px] font-mono text-[#B6A8D9] tabular-nums">
              {recentActivity.length} events
            </span>
          </div>

          <div className="divide-y divide-[#8257FF]/12 flex-1">
            {recentActivity.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[#B6A8D9]">
                Workspace builds and project updates will appear here.
              </div>
            ) : (
              recentActivity.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors group"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-mono text-[#B6A8D9] truncate">
                      {item.meta}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusBadge status={item.status} />
                    <span className="text-[11px] font-mono text-[#B6A8D9] hidden sm:inline tabular-nums">
                      {item.timestamp}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3 flex flex-col justify-between">
          <h2 className="font-display text-sm font-semibold text-[#B6A8D9]">
            Quick Actions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
            {quickActions.map((action, idx) => {
              const Icon = action.icon;
              return (
                <motion.button
                  key={action.title}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: 0.08 + idx * 0.04 }}
                  whileHover={{ y: -2 }}
                  onClick={action.onClick}
                  className="card-glass-purple p-4 rounded-2xl flex flex-col justify-between gap-3 text-left group"
                >
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${action.accentClass}`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors truncate">
                      {action.title}
                    </div>
                    <div className="text-[11px] text-[#B6A8D9] truncate mt-0.5">
                      {action.subtitle}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Recent Projects */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-bold text-white">Recent Projects</h2>
            <button
              type="button"
              onClick={onViewAllProjects}
              className="text-xs font-semibold text-[#C4B5FD] hover:text-[#42B9FF] transition-colors whitespace-nowrap"
            >
              View all ({projects.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-[#B6A8D9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by name..."
              aria-label="Search recent projects"
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl bg-[#100C20]/90 border border-[#8257FF]/22 text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#42B9FF] transition-colors"
            />
          </div>
        </div>

        {projectsLoading ? (
          <div
            aria-label="Loading workspace projects"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {[0, 1, 2].map((slot) => (
              <div
                key={slot}
                className="pf-panel rounded-2xl overflow-hidden p-5 space-y-4"
              >
                <div className="aspect-[16/9] rounded-xl pf-skeleton" />
                <div className="space-y-2.5">
                  <div className="h-4 w-2/3 rounded-md pf-skeleton" />
                  <div className="h-3 w-full rounded-md pf-skeleton" />
                  <div className="h-3 w-4/5 rounded-md pf-skeleton" />
                </div>
                <div className="pt-3 border-t border-white/[0.06] flex justify-between">
                  <div className="h-3 w-1/3 rounded-md pf-skeleton" />
                  <div className="h-3 w-1/4 rounded-md pf-skeleton" />
                </div>
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="card-glass-purple p-12 rounded-2xl text-center space-y-3">
            <p className="text-sm text-white font-semibold">Your workspace is ready</p>
            <p className="text-xs text-[#B6A8D9] max-w-sm mx-auto">
              Generate an application above, click New Project, or import local browser projects.
            </p>
            <button
              type="button"
              onClick={onCreateProject}
              className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl"
            >
              Create New Project
            </button>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="card-glass-purple p-12 rounded-2xl text-center space-y-3">
            <p className="text-sm text-white font-semibold">No matching projects found</p>
            <p className="text-xs text-[#B6A8D9] max-w-sm mx-auto">
              Reset your search query or describe a new app above to generate your next workspace.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 text-xs font-semibold text-white rounded-xl border border-[#8257FF]/40 bg-[#080817] hover:bg-[#8257FF]/25 transition-colors"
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
                onRenameProject={onUpdateProject ? (p) => setEditingProject(p) : undefined}
                onDuplicateProject={onDuplicateProject}
                onDeleteProject={onDeleteProject ? () => setDeletingProject(project) : undefined}
              />
            ))}
          </div>
        )}
      </section>

      {onUpdateProject && (
        <RenameProjectModal
          project={editingProject}
          onClose={() => setEditingProject(null)}
          onSave={onUpdateProject}
        />
      )}

      {onDeleteProject && (
        <DeleteProjectModal
          project={deletingProject}
          onClose={() => setDeletingProject(null)}
          onConfirmDelete={onDeleteProject}
        />
      )}
    </div>
  );
}
