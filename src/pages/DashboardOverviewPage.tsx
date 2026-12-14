import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Database,
  FolderGit2,
  FolderPlus,
  LayoutTemplate,
  Rocket,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { DeploymentRecord, Project, ProjectFramework, UserProfile } from '../types';
import { ProjectCard } from '../components/ui/ProjectCard';

interface DashboardOverviewPageProps {
  user: UserProfile;
  projects: Project[];
  deployments: DeploymentRecord[];
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onViewAllProjects: () => void;
  onCreateWithPrompt?: (promptText: string, framework: ProjectFramework) => void;
  onNavigate?: (route: any) => void;
}

const PROMPT_SUGGESTIONS = [
  {
    label: 'Corporate SaaS Treasury',
    description: 'Multi-currency ledger with approval queues and Postgres schema',
    prompt:
      'Build a multi-currency corporate treasury dashboard with operating balances, pending settlements, and a clean wire transfer ledger.',
    framework: 'React + Vite' as ProjectFramework,
  },
  {
    label: 'Hardware Storefront',
    description: 'Machined compute device page with spec matrix and cart drawer',
    prompt:
      'Create a hardware product storefront with CNC aluminum spec matrix, interactive variant selector, and Stripe checkout.',
    framework: 'Next.js App' as ProjectFramework,
  },
  {
    label: 'Real-Time AI Voice Agent',
    description: 'Streaming waveform visualizer with tool calls and live logs',
    prompt:
      'Build a real-time AI audio chat workspace with animated speech frequency visualizer, conversation transcripts, and low-latency audio hooks.',
    framework: 'React + Vite' as ProjectFramework,
  },
  {
    label: 'API Observability Console',
    description: 'Endpoint p95 latency monitor, error-budgets, and incident router',
    prompt:
      'Build an API latency table sorted by p95 response time, service error budget gauges, and incident alert routing rules.',
    framework: 'Analytics UI' as ProjectFramework,
  },
];

export function DashboardOverviewPage({
  user,
  projects,
  deployments,
  onOpenProject,
  onCreateProject,
  onViewAllProjects,
  onCreateWithPrompt,
  onNavigate,
}: DashboardOverviewPageProps) {
  const [promptInput, setPromptInput] = useState('');
  const [selectedFramework, setSelectedFramework] = useState<ProjectFramework>('React + Vite');
  const [searchQuery, setSearchQuery] = useState('');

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

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed) {
      onCreateProject();
      return;
    }
    if (onCreateWithPrompt) {
      onCreateWithPrompt(trimmed, selectedFramework);
    } else {
      onCreateProject();
    }
  };

  const handleApplySuggestion = (s: (typeof PROMPT_SUGGESTIONS)[0]) => {
    setPromptInput(s.prompt);
    setSelectedFramework(s.framework);
  };

  // Usage metrics calculations
  const totalFiles = projects.reduce((acc, p) => acc + p.files.length, 0);
  const totalPrompts = projects.reduce(
    (acc, p) => acc + p.messages.filter((m) => m.role === 'user').length,
    0
  );
  const promptCreditsUsed = 1420 + totalPrompts * 12;
  const promptCreditsMax = 2500;
  const promptPercent = Math.min(100, Math.round((promptCreditsUsed / promptCreditsMax) * 100));

  const workspaceLimit = 10;
  const workspacePercent = Math.min(100, Math.round((projects.length / workspaceLimit) * 100));

  const storageUsedMb = 48.2;
  const storageMaxMb = 1000;
  const storagePercent = Math.min(100, Math.round((storageUsedMb / storageMaxMb) * 100));

  const deploymentCount = deployments.length;
  const deploymentMax = 10;
  const deploymentPercent = Math.min(100, Math.round((deploymentCount / deploymentMax) * 100));

  return (
    <div className="max-w-6xl mx-auto space-y-10">
      {/* Hero Welcome & Large AI Prompt Box */}
      <section className="space-y-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-violet-300 text-xs font-medium mb-3">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>AI Code Generation Engine · Gemini 4 Hydrogen</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white">
            Build something extraordinary.
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2 max-w-2xl leading-relaxed">
            Welcome back, {user.name.split(' ')[0]}. Describe any full-stack application to synthesize
            TypeScript components, configure Postgres schemas, and deploy live previews instantly.
          </p>
        </div>

        {/* Large AI Prompt Box */}
        <form
          onSubmit={handlePromptSubmit}
          className="relative rounded-2xl bg-[#111114] border border-zinc-800/90 shadow-2xl p-4 sm:p-5 focus-within:border-violet-500/70 focus-within:ring-2 focus-within:ring-violet-500/20 transition-all"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center shrink-0 mt-0.5">
              <Zap className="w-4 h-4 text-violet-400" />
            </div>
            <div className="flex-1 min-w-0">
              <textarea
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Describe the app you want to build..."
                rows={3}
                aria-label="Describe the app you want to build"
                className="w-full bg-transparent border-0 text-sm sm:text-base text-zinc-100 placeholder:text-zinc-500 focus:outline-none resize-none leading-relaxed"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handlePromptSubmit(e);
                  }
                }}
              />
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500 font-medium hidden sm:inline">Stack:</span>
              <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#09090B] border border-zinc-800 text-xs">
                {(['React + Vite', 'Next.js App', 'Analytics UI'] as const).map((fw) => (
                  <button
                    key={fw}
                    type="button"
                    onClick={() => setSelectedFramework(fw)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      selectedFramework === fw
                        ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {fw}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5 ml-auto">
              <span className="text-[11px] text-zinc-500 font-mono hidden md:inline">
                ⌘ + Enter
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 shadow-lg shadow-violet-900/30 hover:shadow-violet-700/50 transition-all whitespace-nowrap active:scale-95"
              >
                <Sparkles className="w-4 h-4" />
                <span>Create Project</span>
                <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
              </button>
            </div>
          </div>
        </form>

        {/* Suggested Prompt Examples */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-zinc-400 tracking-wide uppercase">
            Suggested project recipes:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {PROMPT_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.label}
                type="button"
                onClick={() => handleApplySuggestion(suggestion)}
                className="p-3.5 rounded-xl bg-[#111114] border border-zinc-800/80 hover:border-violet-500/40 hover:bg-[#18181B] text-left transition-all duration-150 group space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              >
                <div className="flex items-center justify-between text-xs font-medium text-zinc-200 group-hover:text-violet-300">
                  <span className="truncate">{suggestion.label}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-500 group-hover:text-violet-400 group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-[11px] text-zinc-500 line-clamp-2 leading-relaxed">
                  {suggestion.description}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Usage Overview with Attractive Progress Bars */}
      <section aria-label="Usage overview" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-zinc-200">
            Resource Usage &amp; Plan Quotas
          </h2>
          <span className="text-xs text-zinc-500 font-mono">Current Plan: {user.plan}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: AI Prompt Iterations */}
          <div className="p-4 rounded-xl bg-[#18181B] border border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">AI Prompt Credits</span>
              <span className="font-mono text-zinc-200 font-semibold tabular-nums">
                {promptCreditsUsed.toLocaleString()} / {promptCreditsMax.toLocaleString()}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 rounded-full transition-all duration-500"
                style={{ width: `${promptPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>{promptPercent}% quota consumed</span>
              <span>Fast &amp; Reasoning</span>
            </div>
          </div>

          {/* Card 2: Active Workspaces */}
          <div className="p-4 rounded-xl bg-[#18181B] border border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Active Workspaces</span>
              <span className="font-mono text-zinc-200 font-semibold tabular-nums">
                {projects.length} / {workspaceLimit}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-500 rounded-full transition-all duration-500"
                style={{ width: `${workspacePercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>{projects.length} workspaces active</span>
              <span className="tabular-nums">{totalFiles} total files</span>
            </div>
          </div>

          {/* Card 3: Database Storage */}
          <div className="p-4 rounded-xl bg-[#18181B] border border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Database Storage</span>
              <span className="font-mono text-zinc-200 font-semibold tabular-nums">
                {storageUsedMb} MB / 1,000 MB
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
                style={{ width: `${Math.max(5, storagePercent)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>PostgreSQL &amp; Buckets</span>
              <span>Healthy</span>
            </div>
          </div>

          {/* Card 4: Deployment Previews */}
          <div className="p-4 rounded-xl bg-[#18181B] border border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Deployments Staged</span>
              <span className="font-mono text-zinc-200 font-semibold tabular-nums">
                {deploymentCount} / {deploymentMax}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-500"
                style={{ width: `${deploymentPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>Edge bundles ready</span>
              <span>100% SLA</span>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Action Shortcuts */}
      <section aria-label="Quick actions" className="space-y-3">
        <div className="text-xs font-semibold text-zinc-400 tracking-wide uppercase">
          Quick Workflows:
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={onCreateProject}
            className="p-3.5 rounded-xl bg-[#111114] border border-zinc-800/80 hover:border-zinc-700 hover:bg-[#18181B] transition-colors flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-violet-500/10 border border-violet-500/25 flex items-center justify-center shrink-0">
              <FolderPlus className="w-4 h-4 text-violet-400" />
            </div>
            <div>
              <div className="text-xs font-medium text-zinc-200">New Project</div>
              <div className="text-[11px] text-zinc-500">Custom starter</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.({ name: 'templates' })}
            className="p-3.5 rounded-xl bg-[#111114] border border-zinc-800/80 hover:border-zinc-700 hover:bg-[#18181B] transition-colors flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/25 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <div className="text-xs font-medium text-zinc-200">Templates</div>
              <div className="text-[11px] text-zinc-500">6 pre-built apps</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.({ name: 'database' })}
            className="p-3.5 rounded-xl bg-[#111114] border border-zinc-800/80 hover:border-zinc-700 hover:bg-[#18181B] transition-colors flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Database className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <div className="text-xs font-medium text-zinc-200">Database</div>
              <div className="text-[11px] text-zinc-500">Postgres &amp; RLS</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.({ name: 'github' })}
            className="p-3.5 rounded-xl bg-[#111114] border border-zinc-800/80 hover:border-zinc-700 hover:bg-[#18181B] transition-colors flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center shrink-0">
              <FolderGit2 className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <div className="text-xs font-medium text-zinc-200">GitHub Sync</div>
              <div className="text-[11px] text-zinc-500">Push &amp; branches</div>
            </div>
          </button>
        </div>
      </section>

      {/* Recent Projects with Stunning Cards */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-semibold text-zinc-100">Recent Projects</h2>
            <button
              type="button"
              onClick={onViewAllProjects}
              className="text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors"
            >
              View all ({projects.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by name..."
              aria-label="Search recent projects"
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl bg-[#111114] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="p-12 rounded-2xl bg-[#111114] border border-zinc-800/80 text-center space-y-3">
            <p className="text-sm text-zinc-300 font-medium">No matching projects found</p>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              Reset your search query or describe a new app above to generate your next workspace.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 text-xs font-medium text-zinc-200 rounded-lg border border-zinc-800 hover:bg-zinc-900 transition-colors"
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
                onNavigateToDeployments={() => onNavigate?.({ name: 'deployments' })}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
