import { useMemo, useState } from 'react';
import {
  FolderPlus,
  Grid,
  List,
  Search,
  ArrowUpRight,
  Sparkles,
} from 'lucide-react';
import type { Project, ProjectStatus } from '../types';
import { ProjectCard } from '../components/ui/ProjectCard';
import { StatusBadge } from '../components/ui/StatusBadge';

interface ProjectsPageProps {
  projects: Project[];
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onNavigateToGitHub?: () => void;
  onNavigateToDatabase?: () => void;
  onNavigateToDeployments?: () => void;
}

const STATUS_FILTERS: ('All' | ProjectStatus)[] = ['All', 'Ready', 'Deployed', 'Building', 'Draft'];

export function ProjectsPage({
  projects,
  onOpenProject,
  onCreateProject,
  onNavigateToGitHub,
  onNavigateToDatabase,
  onNavigateToDeployments,
}: ProjectsPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.repoName.toLowerCase().includes(q) ||
        p.framework.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [projects, search, statusFilter]);

  const totalFiles = projects.reduce((acc, p) => acc + p.files.length, 0);
  const deployedCount = projects.filter((p) => p.status === 'Deployed' || p.status === 'Ready').length;

  return (
    <div className="max-w-6xl mx-auto space-y-7">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50">
            My Projects
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Manage your AI-generated workspaces, linked Git repositories, and preview deployments.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateProject}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 shadow-lg shadow-violet-900/20 hover:shadow-violet-700/40 transition-all whitespace-nowrap shrink-0 active:scale-95"
        >
          <FolderPlus className="w-4 h-4" aria-hidden="true" />
          <span>New Project</span>
        </button>
      </div>

      {/* Quick Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-[#111114] border border-zinc-800/80 text-xs">
        <div className="p-2.5">
          <div className="text-zinc-500 text-[11px]">Total Workspaces</div>
          <div className="font-display text-lg font-bold text-zinc-100 tabular-nums">
            {projects.length}
          </div>
        </div>
        <div className="p-2.5 border-l border-zinc-800/80">
          <div className="text-zinc-500 text-[11px]">Ready / Deployed</div>
          <div className="font-display text-lg font-bold text-emerald-400 tabular-nums">
            {deployedCount}
          </div>
        </div>
        <div className="p-2.5 border-l border-zinc-800/80">
          <div className="text-zinc-500 text-[11px]">Tracked Source Files</div>
          <div className="font-display text-lg font-bold text-zinc-100 tabular-nums">
            {totalFiles}
          </div>
        </div>
        <div className="p-2.5 border-l border-zinc-800/80">
          <div className="text-zinc-500 text-[11px]">Connected Repos</div>
          <div className="font-display text-lg font-bold text-violet-400 tabular-nums">
            {projects.filter((p) => p.repoName).length}
          </div>
        </div>
      </div>

      {/* Controls: Status filter pills, Search, and View Mode Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Status segmented buttons */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-zinc-800/80 overflow-x-auto">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {/* Search box */}
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search workspaces..."
              aria-label="Filter projects"
              className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-xl bg-[#111114] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
          </div>

          {/* Grid vs Table toggle */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-zinc-800/80 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              title="Grid view"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              title="Table view"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'table' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content Rendering: Grid vs Table */}
      {filtered.length === 0 ? (
        <div className="p-14 rounded-2xl bg-[#111114] border border-zinc-800/80 text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-zinc-800/50 border border-zinc-700/50 flex items-center justify-center mx-auto text-zinc-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-zinc-200">No projects match this filter</p>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            Try adjusting your search criteria, or scaffold a brand new workspace.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('All');
            }}
            className="px-4 py-2 text-xs font-medium text-zinc-200 rounded-lg border border-zinc-800 hover:bg-zinc-900 transition-colors"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onOpenProject={onOpenProject}
              onNavigateToGitHub={onNavigateToGitHub}
              onNavigateToDatabase={onNavigateToDatabase}
              onNavigateToDeployments={onNavigateToDeployments}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl bg-[#18181B] border border-zinc-800/80 overflow-hidden shadow-xl shadow-black/20">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800/80 text-[11px] font-semibold text-zinc-400 bg-[#111114]">
                <tr>
                  <th className="px-5 py-3.5">Project Name</th>
                  <th className="px-5 py-3.5">Framework</th>
                  <th className="px-5 py-3.5">Repository</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Tracked Files</th>
                  <th className="px-5 py-3.5 text-right">Last Modified</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filtered.map((project) => (
                  <tr key={project.id} className="hover:bg-zinc-800/40 transition-colors">
                    <td className="px-5 py-4">
                      <div
                        onClick={() => onOpenProject(project.id)}
                        className="font-semibold text-zinc-100 hover:text-violet-300 transition-colors cursor-pointer"
                      >
                        {project.name}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate max-w-xs mt-0.5">
                        {project.description}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-zinc-300 whitespace-nowrap">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#111114] border border-zinc-800">
                        {project.framework}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                      {project.repoName || 'Not linked'}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <StatusBadge status={project.status} />
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-zinc-300 tabular-nums">
                      {project.files.length}
                    </td>
                    <td className="px-5 py-4 text-right text-zinc-400 whitespace-nowrap">
                      {project.updatedAt}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
