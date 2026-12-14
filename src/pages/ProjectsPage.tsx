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
    <div className="max-w-6xl mx-auto space-y-7 relative z-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            My Projects
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            All AI-synthesized workspaces, linked Git repositories, and preview deployments.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateProject}
          className="btn-red-gradient inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 active:scale-95"
        >
          <FolderPlus className="w-4 h-4" aria-hidden="true" />
          <span>New Project</span>
        </button>
      </div>

      {/* Quick Metrics Bar with Crimson Borders */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] text-xs shadow-md shadow-black/30">
        <div className="p-2.5">
          <div className="text-[#A1A1AA] text-[11px]">Total Workspaces</div>
          <div className="font-display text-lg font-bold text-white tabular-nums">
            {projects.length}
          </div>
        </div>
        <div className="p-2.5 border-l border-[rgba(255,50,50,0.15)]">
          <div className="text-[#A1A1AA] text-[11px]">Ready / Deployed</div>
          <div className="font-display text-lg font-bold text-emerald-400 tabular-nums">
            {deployedCount}
          </div>
        </div>
        <div className="p-2.5 border-l border-[rgba(255,50,50,0.15)]">
          <div className="text-[#A1A1AA] text-[11px]">Tracked Source Files</div>
          <div className="font-display text-lg font-bold text-white tabular-nums">
            {totalFiles}
          </div>
        </div>
        <div className="p-2.5 border-l border-[rgba(255,50,50,0.15)]">
          <div className="text-[#A1A1AA] text-[11px]">Connected Repos</div>
          <div className="font-display text-lg font-bold text-[#FF4D4D] tabular-nums">
            {projects.filter((p) => p.repoName).length}
          </div>
        </div>
      </div>

      {/* Controls: Status filter pills, Search, and View Mode Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Status segmented buttons */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101010] border border-[rgba(255,50,50,0.15)] overflow-x-auto">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-[rgba(255,32,32,0.2)] border border-[rgba(255,50,50,0.4)] text-white shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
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
              className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name or repo..."
              aria-label="Filter projects"
              className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.2)] text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF2020] transition-colors"
            />
          </div>

          {/* Grid vs Table toggle */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101010] border border-[rgba(255,50,50,0.15)] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              title="Grid view"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[rgba(255,32,32,0.2)] text-white border border-[rgba(255,50,50,0.3)]'
                  : 'text-[#A1A1AA] hover:text-white'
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
                viewMode === 'table'
                  ? 'bg-[rgba(255,32,32,0.2)] text-white border border-[rgba(255,50,50,0.3)]'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content Rendering: Grid vs Table */}
      {filtered.length === 0 ? (
        <div className="p-14 rounded-2xl bg-[#171313] border border-[rgba(255,50,50,0.15)] text-center space-y-3 shadow-xl">
          <div className="w-10 h-10 rounded-xl bg-[rgba(255,32,32,0.1)] border border-[rgba(255,50,50,0.25)] flex items-center justify-center mx-auto text-[#FF2020]">
            <Sparkles className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-white">No projects match this filter</p>
          <p className="text-xs text-[#A1A1AA] max-w-sm mx-auto">
            Adjust your filter criteria or scaffold a brand new workspace.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('All');
            }}
            className="px-4 py-2 text-xs font-semibold text-white rounded-lg border border-[rgba(255,50,50,0.3)] bg-[#101010] hover:bg-[rgba(255,32,32,0.15)] transition-colors"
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
        <div className="rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] overflow-hidden shadow-xl shadow-black/30">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[rgba(255,50,50,0.15)] text-[11px] font-semibold text-[#A1A1AA] bg-[#101010]">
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
              <tbody className="divide-y divide-[rgba(255,50,50,0.1)]">
                {filtered.map((project) => (
                  <tr key={project.id} className="hover:bg-[rgba(255,32,32,0.06)] transition-colors">
                    <td className="px-5 py-4">
                      <div
                        onClick={() => onOpenProject(project.id)}
                        className="font-semibold text-white hover:text-[#FF4D4D] transition-colors cursor-pointer"
                      >
                        {project.name}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] truncate max-w-xs mt-0.5">
                        {project.description}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-zinc-300 whitespace-nowrap">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#101010] border border-[rgba(255,50,50,0.2)]">
                        {project.framework}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-mono text-[11px] text-[#A1A1AA] whitespace-nowrap">
                      {project.repoName || 'Not linked'}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <StatusBadge status={project.status} />
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-zinc-300 tabular-nums">
                      {project.files.length}
                    </td>
                    <td className="px-5 py-4 text-right text-[#A1A1AA] whitespace-nowrap">
                      {project.updatedAt}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF4D4D] hover:text-[#FF2020] transition-colors whitespace-nowrap"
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
