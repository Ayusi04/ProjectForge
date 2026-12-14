import { useMemo, useState } from 'react';
import { ArrowUpRight, FolderPlus, Search } from 'lucide-react';
import type { Project, ProjectStatus } from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';

interface ProjectsPageProps {
  projects: Project[];
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
}

const STATUS_FILTERS: ('All' | ProjectStatus)[] = ['All', 'Ready', 'Deployed', 'Building', 'Draft'];

export function ProjectsPage({
  projects,
  onOpenProject,
  onCreateProject,
}: ProjectsPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.repoName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [projects, search, statusFilter]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
            My Projects
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            All application workspaces, linked repositories, and active branches.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateProject}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-4 h-4" aria-hidden="true" />
          <span>New Project</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-zinc-800/80 overflow-x-auto">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name or repo..."
            aria-label="Filter projects"
            className="w-full pl-9 pr-3.5 py-2 text-sm rounded-lg bg-[#111114] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#111114] border border-zinc-800/80 text-center">
          <p className="text-sm font-medium text-zinc-200">No projects match this filter</p>
          <p className="text-xs text-zinc-500 mt-1">
            Adjust the status filter or create a new project workspace.
          </p>
        </div>
      ) : (
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-800/80 text-xs text-zinc-400 bg-[#0E0E11]">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Project</th>
                  <th className="px-5 py-3.5 font-medium">Framework</th>
                  <th className="px-5 py-3.5 font-medium">Repository</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 font-medium text-right">Files</th>
                  <th className="px-5 py-3.5 font-medium text-right">Updated</th>
                  <th className="px-5 py-3.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filtered.map((project) => (
                  <tr key={project.id} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-medium text-zinc-100">{project.name}</div>
                      <div className="text-xs text-zinc-500 truncate max-w-xs mt-0.5">
                        {project.description}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-xs text-zinc-300 whitespace-nowrap">
                      {project.framework}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-zinc-400 whitespace-nowrap">
                      {project.repoName}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={project.status} />
                    </td>
                    <td className="px-5 py-4 text-right font-mono text-xs text-zinc-300 tabular-nums">
                      {project.files.length}
                    </td>
                    <td className="px-5 py-4 text-right text-xs text-zinc-400 whitespace-nowrap">
                      {project.updatedAt}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300 whitespace-nowrap"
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
