import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  FolderPlus,
  Grid,
  List,
  Loader2,
  RefreshCw,
  Search,
  ArrowUpRight,
  Sparkles,
} from 'lucide-react';
import type { LocalMigrationCandidate, Project, ProjectFramework, ProjectStatus } from '../types';
import { ProjectCard } from '../components/ui/ProjectCard';
import {
  DeleteProjectModal,
  LocalMigrationBanner,
  RenameProjectModal,
} from '../components/ui/ProjectActionsModals';
import { StatusBadge } from '../components/ui/StatusBadge';

interface ProjectsPageProps {
  projects: Project[];
  projectsLoading?: boolean;
  projectsError?: string | null;
  onRetryLoad?: () => void;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onNavigateToGitHub?: () => void;
  onNavigateToDatabase?: () => void;
  onNavigateToDeployments?: () => void;
  onDuplicateProject?: (projectId: string) => void;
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
}

const STATUS_FILTERS: ('All' | ProjectStatus)[] = ['All', 'Ready', 'Deployed', 'Building', 'Draft'];

export function ProjectsPage({
  projects,
  projectsLoading = false,
  projectsError = null,
  onRetryLoad,
  onOpenProject,
  onCreateProject,
  onNavigateToGitHub,
  onNavigateToDatabase,
  onNavigateToDeployments,
  onDuplicateProject,
  onUpdateProject,
  onDeleteProject,
  localImportCandidates = [],
  isImportingLocal = false,
  importLocalResult = null,
  localImportDismissed = false,
  onImportLocalProjects,
  onDismissLocalImport,
}: ProjectsPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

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
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            My Projects
          </h1>
          <p className="text-sm text-[#B6A8D9] mt-1">
            All AI-synthesized workspaces, linked Git repositories, and preview deployments.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateProject}
          className="btn-purple-gradient inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-4 h-4" aria-hidden="true" />
          <span>New Project</span>
        </button>
      </div>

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
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/35 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{projectsError}</span>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#080817] border border-white/15 text-white hover:border-[#8257FF]/50 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Quick Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-2xl bg-[#211638]/75 backdrop-blur-xl border border-[#8257FF]/20 text-xs shadow-lg">
        <div className="p-2.5">
          <div className="text-[#B6A8D9] text-[11px]">Total Workspaces</div>
          <div className="font-display text-lg font-bold text-white tabular-nums">
            {projects.length}
          </div>
        </div>
        <div className="p-2.5 border-l border-white/[0.08]">
          <div className="text-[#B6A8D9] text-[11px]">Ready / Deployed</div>
          <div className="font-display text-lg font-bold text-[#42B9FF] tabular-nums">
            {deployedCount}
          </div>
        </div>
        <div className="p-2.5 border-l border-white/[0.08]">
          <div className="text-[#B6A8D9] text-[11px]">Tracked Source Files</div>
          <div className="font-display text-lg font-bold text-white tabular-nums">
            {totalFiles}
          </div>
        </div>
        <div className="p-2.5 border-l border-white/[0.08]">
          <div className="text-[#B6A8D9] text-[11px]">Connected Repos</div>
          <div className="font-display text-lg font-bold text-[#C4B5FD] tabular-nums">
            {projects.filter((p) => p.repoName).length}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#17102B]/85 border border-white/[0.08] overflow-x-auto">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-[#8257FF]/25 border border-[#8257FF]/45 text-white'
                  : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-[#B6A8D9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name or repo..."
              aria-label="Filter projects"
              className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-xl bg-[#211638]/75 border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/65 focus:outline-none focus:border-[#8257FF] transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#17102B] border border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              title="Grid view"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#8257FF]/25 text-white border border-[#8257FF]/40'
                  : 'text-[#B6A8D9] hover:text-white'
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
                  ? 'bg-[#8257FF]/25 text-white border border-[#8257FF]/40'
                  : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {projectsLoading ? (
        <div className="card-glass-purple p-14 rounded-2xl text-center space-y-3">
          <Loader2 className="w-6 h-6 text-[#42B9FF] animate-spin mx-auto" />
          <p className="text-sm font-semibold text-white">Loading your workspace projects...</p>
          <p className="text-xs text-[#B6A8D9]">Syncing files, snapshots, and settings from Supabase.</p>
        </div>
      ) : projects.length === 0 ? (
        <div className="card-glass-purple p-14 rounded-2xl text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-[#8257FF]/15 border border-[#8257FF]/35 flex items-center justify-center mx-auto text-[#42B9FF]">
            <Sparkles className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-white">No workspace projects yet</p>
          <p className="text-xs text-[#B6A8D9] max-w-sm mx-auto">
            Create your first AI-powered project or import existing local workspace backups.
          </p>
          <button
            type="button"
            onClick={onCreateProject}
            className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl"
          >
            Create First Project
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card-glass-purple p-14 rounded-2xl text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-[#8257FF]/15 border border-[#8257FF]/35 flex items-center justify-center mx-auto text-[#42B9FF]">
            <Sparkles className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-white">No projects match this filter</p>
          <p className="text-xs text-[#B6A8D9] max-w-sm mx-auto">
            Adjust your filter criteria or scaffold a brand new workspace.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('All');
            }}
            className="px-4 py-2 text-xs font-semibold text-white rounded-xl border border-[#8257FF]/35 bg-[#080817] hover:bg-[#8257FF]/20 transition-colors"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((project, idx) => (
            <motion.div
              key={project.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.04 }}
            >
              <ProjectCard
                project={project}
                onOpenProject={onOpenProject}
                onNavigateToGitHub={onNavigateToGitHub}
                onNavigateToDatabase={onNavigateToDatabase}
                onNavigateToDeployments={onNavigateToDeployments}
                onRenameProject={onUpdateProject ? (p) => setEditingProject(p) : undefined}
                onDuplicateProject={onDuplicateProject}
                onDeleteProject={onDeleteProject ? () => setDeletingProject(project) : undefined}
              />
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#211638]/75 backdrop-blur-xl border border-[#8257FF]/20 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] text-[11px] font-semibold text-[#B6A8D9] bg-[#17102B]/85">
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
              <tbody className="divide-y divide-white/[0.06]">
                {filtered.map((project) => (
                  <tr key={project.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="px-5 py-4">
                      <div
                        onClick={() => onOpenProject(project.id)}
                        className="font-semibold text-white hover:text-[#42B9FF] transition-colors cursor-pointer"
                      >
                        {project.name}
                      </div>
                      <div className="text-[11px] text-[#B6A8D9] truncate max-w-xs mt-0.5">
                        {project.description}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-200 whitespace-nowrap">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-[#080817] border border-white/[0.08]">
                        {project.framework}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-mono text-[11px] text-[#B6A8D9] whitespace-nowrap">
                      {project.repoName || 'Not linked'}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <StatusBadge status={project.status} />
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-slate-200 tabular-nums">
                      {project.files.length}
                    </td>
                    <td className="px-5 py-4 text-right text-[#B6A8D9] whitespace-nowrap">
                      {project.updatedAt}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#C4B5FD] hover:text-[#42B9FF] transition-colors whitespace-nowrap"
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
