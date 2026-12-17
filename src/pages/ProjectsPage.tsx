import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Copy,
  FolderPlus,
  Grid,
  List,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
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
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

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

  const totalFiles = projects.reduce(
    (acc, p) => acc + (typeof p.fileCount === 'number' ? p.fileCount : p.files.length),
    0
  );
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#080817] border border-[#8257FF]/35 text-white hover:border-[#42B9FF] shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Quick Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl pf-panel text-xs">
        <div className="p-2">
          <div className="text-[#B6A8D9] text-[11px]">Total Workspaces</div>
          <div className="font-display text-lg font-bold text-white tabular-nums mt-0.5">
            {projects.length}
          </div>
        </div>
        <div className="p-2 border-l border-white/[0.08]">
          <div className="text-[#B6A8D9] text-[11px]">Ready / Deployed</div>
          <div className="font-display text-lg font-bold text-[#42B9FF] tabular-nums mt-0.5">
            {deployedCount}
          </div>
        </div>
        <div className="p-2 border-l border-white/[0.08]">
          <div className="text-[#B6A8D9] text-[11px]">Tracked Source Files</div>
          <div className="font-display text-lg font-bold text-white tabular-nums mt-0.5">
            {totalFiles}
          </div>
        </div>
        <div className="p-2 border-l border-white/[0.08]">
          <div className="text-[#B6A8D9] text-[11px]">Connected Repos</div>
          <div className="font-display text-lg font-bold text-[#C4B5FD] tabular-nums mt-0.5">
            {projects.filter((p) => p.repoName).length}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#100C20]/90 border border-white/[0.08] overflow-x-auto">
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="pf-projects-status-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#8257FF]/26 border border-[#8257FF]/50"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{status}</span>
              </button>
            );
          })}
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
        <div
          aria-label="Loading workspace projects"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {[0, 1, 2, 3, 4, 5].map((slot) => (
            <div key={slot} className="pf-panel rounded-2xl overflow-hidden p-5 space-y-4">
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
                      {typeof project.fileCount === 'number' ? project.fileCount : project.files.length}
                    </td>
                    <td className="px-5 py-4 text-right text-[#B6A8D9] whitespace-nowrap">
                      {project.updatedAt}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#C4B5FD] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {onUpdateProject && (
                          <button
                            type="button"
                            onClick={() => setEditingProject(project)}
                            title={`Rename ${project.name}`}
                            aria-label={`Rename ${project.name}`}
                            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-white hover:bg-white/[0.06] transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {onDuplicateProject && (
                          <button
                            type="button"
                            disabled={duplicatingId === project.id}
                            onClick={() => {
                              setDuplicatingId(project.id);
                              void Promise.resolve(onDuplicateProject(project.id)).finally(() =>
                                setDuplicatingId(null)
                              );
                            }}
                            title={`Duplicate ${project.name}`}
                            aria-label={`Duplicate ${project.name}`}
                            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-white hover:bg-white/[0.06] transition-colors disabled:opacity-40"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {onDeleteProject && (
                          <button
                            type="button"
                            onClick={() => setDeletingProject(project)}
                            title={`Delete ${project.name}`}
                            aria-label={`Delete ${project.name}`}
                            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-white hover:bg-[#8257FF]/20 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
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
