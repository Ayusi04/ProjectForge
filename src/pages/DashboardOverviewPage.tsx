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
    <div className="max-w-6xl mx-auto space-y-10 relative z-10">
      {/* Hero Welcome & Glowing AI Prompt Box */}
      <section className="space-y-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-semibold mb-3 shadow-[0_0_15px_rgba(168,85,247,0.25)]">
            <Sparkles className="w-3.5 h-3.5 text-purple-400 animate-pulse" />
            <span>AI Code Generation Engine · Gemini 4 Hydrogen</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
            Build Beyond Limits.
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2 max-w-2xl leading-relaxed">
            Your AI-powered cloud development universe. Describe any full-stack application to synthesize
            TypeScript components, configure Postgres schemas, and deploy live previews instantly.
          </p>
        </div>

        {/* Large Glowing AI Prompt Box */}
        <form
          onSubmit={handlePromptSubmit}
          className="relative rounded-2xl bg-[#0f111a]/80 backdrop-blur-xl border border-purple-500/30 shadow-[0_0_40px_rgba(147,51,234,0.18)] p-4 sm:p-6 focus-within:border-purple-400 focus-within:ring-2 focus-within:ring-purple-500/30 transition-all duration-300"
        >
          {/* Subtle top ambient purple gradient bar */}
          <div className="absolute top-0 left-8 right-8 h-[1px] bg-gradient-to-r from-transparent via-purple-500/60 to-transparent" />

          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_15px_rgba(147,51,234,0.3)]">
              <Zap className="w-4 h-4 text-purple-400" />
            </div>
            <div className="flex-1 min-w-0">
              <textarea
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Describe the full-stack app you want to build in natural language..."
                rows={3}
                aria-label="Describe the app you want to build"
                className="w-full bg-transparent border-0 text-sm sm:text-base text-white placeholder:text-zinc-500 focus:outline-none resize-none leading-relaxed"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handlePromptSubmit(e);
                  }
                }}
              />
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-purple-500/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-medium hidden sm:inline">Stack:</span>
              <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#07080f] border border-purple-500/20 text-xs">
                {(['React + Vite', 'Next.js App', 'Analytics UI'] as const).map((fw) => (
                  <button
                    key={fw}
                    type="button"
                    onClick={() => setSelectedFramework(fw)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                      selectedFramework === fw
                        ? 'bg-purple-600/30 border border-purple-500/50 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {fw}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <span className="text-[11px] text-zinc-500 font-mono hidden md:inline">
                ⌘ + Enter
              </span>
              <button
                type="submit"
                className="btn-purple-gradient inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap active:scale-95"
              >
                <Sparkles className="w-4 h-4" />
                <span>Synthesize Project</span>
                <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
              </button>
            </div>
          </div>
        </form>

        {/* Suggested Prompt Examples */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-zinc-400 tracking-wider uppercase">
            Suggested project recipes:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {PROMPT_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.label}
                type="button"
                onClick={() => handleApplySuggestion(suggestion)}
                className="card-glass-purple p-3.5 rounded-xl text-left transition-all duration-200 group space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-white group-hover:text-purple-300">
                  <span className="truncate">{suggestion.label}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-400 group-hover:text-purple-400 group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                  {suggestion.description}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Usage Overview with Glowing Progress Bars */}
      <section aria-label="Usage overview" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-white">
            Resource Usage &amp; Plan Quotas
          </h2>
          <span className="text-xs text-zinc-400 font-mono">Current Plan: {user.plan}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: AI Prompt Iterations */}
          <div className="card-glass-purple p-4 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">AI Prompt Credits</span>
              <span className="font-mono text-white font-semibold tabular-nums">
                {promptCreditsUsed.toLocaleString()} / {promptCreditsMax.toLocaleString()}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#07080f] border border-purple-500/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-600 via-indigo-500 to-blue-500 rounded-full shadow-[0_0_12px_rgba(147,51,234,0.6)] transition-all duration-500"
                style={{ width: `${promptPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>{promptPercent}% quota consumed</span>
              <span>Fast &amp; Reasoning</span>
            </div>
          </div>

          {/* Card 2: Active Workspaces */}
          <div className="card-glass-purple p-4 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Active Workspaces</span>
              <span className="font-mono text-white font-semibold tabular-nums">
                {projects.length} / {workspaceLimit}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#07080f] border border-purple-500/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full shadow-[0_0_12px_rgba(99,102,241,0.6)] transition-all duration-500"
                style={{ width: `${workspacePercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>{projects.length} workspaces active</span>
              <span className="tabular-nums">{totalFiles} total files</span>
            </div>
          </div>

          {/* Card 3: Database Storage */}
          <div className="card-glass-purple p-4 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Database Storage</span>
              <span className="font-mono text-white font-semibold tabular-nums">
                {storageUsedMb} MB / 1,000 MB
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#07080f] border border-purple-500/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full shadow-[0_0_10px_rgba(52,211,153,0.5)] transition-all duration-500"
                style={{ width: `${Math.max(5, storagePercent)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>PostgreSQL &amp; Buckets</span>
              <span>Nominal</span>
            </div>
          </div>

          {/* Card 4: Deployment Previews */}
          <div className="card-glass-purple p-4 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Deployments Staged</span>
              <span className="font-mono text-white font-semibold tabular-nums">
                {deploymentCount} / {deploymentMax}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#07080f] border border-purple-500/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full shadow-[0_0_10px_rgba(59,130,246,0.5)] transition-all duration-500"
                style={{ width: `${deploymentPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>Edge bundles ready</span>
              <span>100% SLA</span>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Action Shortcuts */}
      <section aria-label="Quick actions" className="space-y-3">
        <div className="text-xs font-semibold text-zinc-400 tracking-wider uppercase">
          Quick Workflows:
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={onCreateProject}
            className="card-glass-purple p-3.5 rounded-xl transition-all flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/40 flex items-center justify-center shrink-0">
              <FolderPlus className="w-4 h-4 text-purple-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">New Project</div>
              <div className="text-[11px] text-zinc-400">Custom starter</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.({ name: 'templates' })}
            className="card-glass-purple p-3.5 rounded-xl transition-all flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Templates</div>
              <div className="text-[11px] text-zinc-400">6 pre-built apps</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.({ name: 'database' })}
            className="card-glass-purple p-3.5 rounded-xl transition-all flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Database className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Database</div>
              <div className="text-[11px] text-zinc-400">Postgres &amp; RLS</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.({ name: 'github' })}
            className="card-glass-purple p-3.5 rounded-xl transition-all flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0">
              <FolderGit2 className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">GitHub Sync</div>
              <div className="text-[11px] text-zinc-400">Push &amp; branches</div>
            </div>
          </button>
        </div>
      </section>

      {/* Recent Projects with Stunning Cards */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-bold text-white">Recent Projects</h2>
            <button
              type="button"
              onClick={onViewAllProjects}
              className="text-xs font-semibold text-purple-400 hover:text-purple-300 transition-colors"
            >
              View all ({projects.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by name..."
              aria-label="Search recent projects"
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl bg-[#0f111a] border border-purple-500/25 text-white placeholder:text-zinc-500 focus:outline-none focus:border-purple-400 transition-colors"
            />
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="card-glass-purple p-12 rounded-2xl text-center space-y-3">
            <p className="text-sm text-white font-semibold">No matching projects found</p>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto">
              Reset your search query or describe a new app above to generate your next workspace.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg border border-purple-500/30 bg-[#07080f] hover:bg-purple-600/20 transition-colors"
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
