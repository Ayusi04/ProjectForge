import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Code2,
  Database,
  FolderGit2,
  FolderKanban,
  Layers,
  MonitorPlay,
  Plus,
  Rocket,
  Sparkles,
  TerminalSquare,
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

export function DashboardOverviewPage({
  user,
  projects,
  projectsLoading = false,
  projectsError = null,
  onRetryLoad,
  deployments,
  onOpenProject,
  onCreateProject,
  onViewAllProjects,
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
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const firstName = user.name.split(' ')[0] || 'Developer';
  const activeProjectId = projects[0]?.id ?? '';
  const recentProjects = useMemo(() => projects.slice(0, 6), [projects]);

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
        label: 'Indexed Source Files',
        valueText: `${totalFiles} ${totalFiles === 1 ? 'file' : 'files'}`,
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
      title: 'AI Builder',
      subtitle: 'Prompt & generate apps',
      icon: Sparkles,
      accentClass: 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#C4B5FD]',
      onClick: () =>
        onNavigate?.({ name: 'ai-builder', projectId: activeProjectId || undefined }),
    },
    {
      title: 'Code Editor',
      subtitle: 'Monaco files & terminal',
      icon: Code2,
      accentClass: 'bg-[#42B9FF]/14 border-[#42B9FF]/35 text-[#42B9FF]',
      onClick: () =>
        onNavigate?.({ name: 'code-editor', projectId: activeProjectId || undefined }),
    },
    {
      title: 'Live Preview',
      subtitle: 'Responsive app viewer',
      icon: MonitorPlay,
      accentClass: 'bg-[#42B9FF]/14 border-[#42B9FF]/30 text-[#42B9FF]',
      onClick: () =>
        onNavigate?.({ name: 'live-preview', projectId: activeProjectId || undefined }),
    },
    {
      title: 'Deployments',
      subtitle: 'Releases, domains & env',
      icon: Rocket,
      accentClass: 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#C4B5FD]',
      onClick: () => onNavigate?.({ name: 'deployments', initialTab: 'history' }),
    },
    {
      title: 'GitHub',
      subtitle: 'Repos, branches & sync',
      icon: FolderGit2,
      accentClass: 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#C4B5FD]',
      onClick: () => onNavigate?.({ name: 'github' }),
    },
    {
      title: 'Database',
      subtitle: 'Supabase & SQL tables',
      icon: Database,
      accentClass: 'bg-[#42B9FF]/14 border-[#42B9FF]/35 text-[#42B9FF]',
      onClick: () => onNavigate?.({ name: 'database' }),
    },
  ];

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - deploySuccessRate / 100);

  return (
    <div className="max-w-6xl mx-auto space-y-7 relative z-10">
      {/* 1. Welcome Header */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative rounded-2xl pf-panel p-6 sm:p-8 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute -top-28 -right-20 w-80 h-80 rounded-full bg-gradient-to-br from-[#8257FF]/22 to-[#42B9FF]/14 blur-3xl pointer-events-none"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A9B5DC]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#42B9FF]">
                <TerminalSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{user.plan} Workspace</span>
              </span>
              <span aria-hidden="true" className="text-[#6EA8FF]/45">·</span>
              <span className="tabular-nums">
                {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              </span>
              <span aria-hidden="true" className="text-[#6EA8FF]/45">·</span>
              <span className="tabular-nums">{liveDeploymentsCount} live on edge</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Command Center{' '}
              <span className="bg-gradient-to-r from-[#EDE9FE] via-[#C4B5FD] to-[#42B9FF] bg-clip-text text-transparent">
                · {firstName}
              </span>
            </h1>

            <p className="text-sm text-[#A9B5DC] max-w-2xl leading-relaxed">
              Orbital control deck for your AI applications, active cloud sandboxes, edge
              deployments, and connected infrastructure.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate?.({ name: 'ai-builder', projectId: activeProjectId || undefined })
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#DDE7FF] rounded-xl bg-[#040714]/82 border border-[#6EA8FF]/28 hover:border-[#42B9FF]/55 hover:text-white transition-all whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>Open AI Studio</span>
            </button>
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
              className="px-3 py-1.5 rounded-lg bg-[#040714] border border-[#6EA8FF]/35 text-white hover:border-[#42B9FF] shrink-0 whitespace-nowrap"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* 2. Workspace Overview Stats */}
      <section aria-label="Workspace overview" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {overviewStats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.04 }}
              whileHover={{ y: -2 }}
              className="card-glass-purple p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between min-h-[116px]"
            >
              <div
                aria-hidden="true"
                className={`absolute inset-0 bg-gradient-to-br ${stat.glow} opacity-60 pointer-events-none`}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#A9B5DC]">{stat.label}</span>
                <div className="w-8 h-8 rounded-lg bg-[#040714]/80 border border-[#6EA8FF]/22 flex items-center justify-center shrink-0">
                  <Icon className={`w-4 h-4 ${stat.accent}`} aria-hidden="true" />
                </div>
              </div>
              <div className="relative z-10 mt-3 flex items-baseline justify-between gap-2">
                <span className="font-display text-3xl font-bold text-white tabular-nums tracking-tight">
                  {stat.value}
                </span>
                <span className="text-[11px] font-mono text-[#42B9FF]">{stat.trend}</span>
              </div>
              <div className="relative z-10 mt-1 text-[11px] text-[#A9B5DC]/85">{stat.meta}</div>
            </motion.div>
          );
        })}
      </section>

      {/* 3. Interactive 3D Orbital Command View (real user projects) */}
      <OrbitalCommandViewport
        projects={projects}
        liveDeploymentsCount={liveDeploymentsCount}
        totalDeploymentsCount={deployments.length}
        onOpenProject={onOpenProject}
        onCreateProject={onCreateProject}
      />

      {/* 4. Quick Actions */}
      <section aria-label="Quick actions" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-white">Quick Actions</h2>
          <span className="text-xs text-[#A9B5DC]">Jump directly to any workspace tool</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickActions.map((action, idx) => {
            const Icon = action.icon;
            return (
              <motion.button
                key={action.title}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.03 }}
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
                  <div className="text-[11px] text-[#A9B5DC] truncate mt-0.5">
                    {action.subtitle}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* 5. Recent Activity & Usage Overview */}
      <section aria-label="Recent activity and usage overview" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-glass-purple rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#6EA8FF]/14 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
              <span>Recent Activity</span>
            </h2>
            <span className="text-[11px] font-mono text-[#A9B5DC] tabular-nums">
              {recentActivity.length} events
            </span>
          </div>

          <div className="divide-y divide-[#6EA8FF]/10 flex-1">
            {recentActivity.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[#A9B5DC]">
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
                    <div className="text-[11px] font-mono text-[#A9B5DC] truncate">
                      {item.meta}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusBadge status={item.status} />
                    <span className="text-[11px] font-mono text-[#A9B5DC] hidden sm:inline tabular-nums">
                      {item.timestamp}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 card-glass-purple rounded-2xl p-5 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Usage Overview</h2>
              <p className="text-xs text-[#A9B5DC] mt-0.5">Workspace capacity &amp; edge health</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.({ name: 'billing' })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#42B9FF] hover:text-white transition-colors shrink-0"
            >
              <span>Billing</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#040714]/75 border border-[#6EA8FF]/18">
            <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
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
                  stroke="rgba(110, 168, 255, 0.16)"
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
                  transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-base font-bold text-white tabular-nums">
                  {deployments.length > 0 ? `${deploySuccessRate}%` : '—'}
                </span>
                <span className="text-[10px] text-[#A9B5DC]">
                  {deployments.length > 0 ? 'Healthy' : 'Idle'}
                </span>
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <div className="text-xs font-semibold text-white">Edge Build Pipeline</div>
              <div className="text-[11px] text-[#A9B5DC] tabular-nums">
                {liveDeploymentsCount} of {deployments.length} builds live
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.({ name: 'deployments', initialTab: 'history' })}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#42B9FF] hover:text-white transition-colors"
              >
                <span>View deployments</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {usageMetrics.map((metric, idx) => (
              <div key={metric.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#DDE7FF]">{metric.label}</span>
                  <span className="font-mono text-[11px] text-[#A9B5DC] tabular-nums">
                    {metric.valueText}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#040714] border border-[#6EA8FF]/16 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${metric.pct}%` }}
                    transition={{ duration: 0.65, delay: 0.08 + idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                    className="h-full rounded-full bg-gradient-to-r from-[#8257FF] to-[#42B9FF]"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Recent Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Recent Projects</h2>
            <p className="text-xs text-[#A9B5DC] mt-0.5">
              Pick up where you left off or manage all workspaces in My Projects.
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllProjects}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#42B9FF] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <span>View all ({projects.length})</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {projectsLoading ? (
          <div
            aria-label="Loading workspace projects"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {[0, 1, 2].map((slot) => (
              <div key={slot} className="pf-panel rounded-2xl overflow-hidden p-5 space-y-4">
                <div className="aspect-[16/9] rounded-xl pf-skeleton" />
                <div className="space-y-2.5">
                  <div className="h-4 w-2/3 rounded-md pf-skeleton" />
                  <div className="h-3 w-full rounded-md pf-skeleton" />
                  <div className="h-3 w-4/5 rounded-md pf-skeleton" />
                </div>
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="card-glass-purple p-10 rounded-2xl text-center space-y-3">
            <p className="text-sm text-white font-semibold">Your workspace is ready</p>
            <p className="text-xs text-[#A9B5DC] max-w-sm mx-auto">
              Start a project with the AI Builder or create an empty workspace to begin coding.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate?.({ name: 'ai-builder' })}
                className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open AI Builder</span>
              </button>
              <button
                type="button"
                onClick={onCreateProject}
                className="px-4 py-2 text-xs font-semibold text-[#DDE7FF] rounded-xl border border-[#6EA8FF]/30 bg-[#040714] hover:border-[#42B9FF] transition-colors"
              >
                New Blank Project
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {recentProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpenProject={onOpenProject}
                onNavigateToGitHub={() => onNavigate?.({ name: 'github' })}
                onNavigateToDatabase={() => onNavigate?.({ name: 'database' })}
                onNavigateToDeployments={() =>
                  onNavigate?.({ name: 'deployments', initialTab: 'history' })
                }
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
