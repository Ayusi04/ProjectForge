import { useMemo, useState } from 'react';
import { ArrowUpRight, FolderPlus, Search } from 'lucide-react';
import type { DeploymentRecord, Project, UserProfile } from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';

interface DashboardOverviewPageProps {
  user: UserProfile;
  projects: Project[];
  deployments: DeploymentRecord[];
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onViewAllProjects: () => void;
}

export function DashboardOverviewPage({
  user,
  projects,
  deployments,
  onOpenProject,
  onCreateProject,
  onViewAllProjects,
}: DashboardOverviewPageProps) {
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

  const totalFiles = projects.reduce((acc, p) => acc + p.files.length, 0);
  const totalPrompts = projects.reduce(
    (acc, p) => acc + p.messages.filter((m) => m.role === 'user').length,
    0
  );

  return (
    <div className="max-w-6xl mx-auto space-y-10">
      {/* Welcome Section */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-zinc-50">
            Welcome back, {user.name.split(' ')[0]}
          </h1>
          <p className="text-sm text-zinc-400 mt-2 max-w-2xl">
            Resume an active codebase in the AI Builder, inspect managed schema tables, or scaffold
            a new full-stack project.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-4 h-4" aria-hidden="true" />
            <span>Create New Project</span>
          </button>
        </div>
      </section>

      {/* Usage Statistics */}
      <section aria-label="Usage statistics">
        <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl bg-[#111114] border border-zinc-800/80 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80">
          <div className="p-5">
            <div className="text-xs text-zinc-400">Active Projects</div>
            <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
              {projects.length}
            </div>
            <div className="text-xs text-zinc-500 mt-1">Local workspace synced</div>
          </div>

          <div className="p-5">
            <div className="text-xs text-zinc-400">Tracked Source Files</div>
            <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
              {totalFiles}
            </div>
            <div className="text-xs text-zinc-500 mt-1">Across TypeScript & SQL</div>
          </div>

          <div className="p-5">
            <div className="text-xs text-zinc-400">Prompt Iterations</div>
            <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
              {totalPrompts}
            </div>
            <div className="text-xs text-zinc-500 mt-1 tabular-nums">2,500 monthly Pro quota</div>
          </div>

          <div className="p-5">
            <div className="text-xs text-zinc-400">Deployment Previews</div>
            <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
              {deployments.length}
            </div>
            <div className="text-xs text-zinc-500 mt-1">Preview manifests staged</div>
          </div>
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-semibold text-zinc-100">Recent Projects</h2>
            <button
              type="button"
              onClick={onViewAllProjects}
              className="text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors"
            >
              View all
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
              placeholder="Search projects..."
              aria-label="Search recent projects"
              className="w-full pl-9 pr-3.5 py-2 text-sm rounded-lg bg-[#111114] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="p-10 rounded-xl bg-[#111114] border border-zinc-800/80 text-center">
            <p className="text-sm text-zinc-300 font-medium">No matching projects found</p>
            <p className="text-xs text-zinc-500 mt-1">
              Clear your search filter or initialize a new project workspace.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-4 px-4 py-2 text-xs font-medium text-zinc-200 rounded-lg border border-zinc-800 hover:bg-zinc-900"
            >
              Reset Search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 hover:border-zinc-700 transition-colors flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-zinc-100 truncate">
                      {project.name}
                    </h3>
                    <StatusBadge status={project.status} />
                  </div>

                  <div className="flex items-center gap-2 text-xs text-zinc-500 mt-1.5">
                    <span>{project.framework}</span>
                    <span aria-hidden="true">·</span>
                    <span>{project.files.length} files</span>
                    <span aria-hidden="true">·</span>
                    <span>{project.updatedAt}</span>
                  </div>

                  <p className="text-sm text-zinc-400 leading-relaxed mt-3 line-clamp-2">
                    {project.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-zinc-800/80 flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-zinc-500 truncate">
                    {project.branch}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Open Builder</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
