import { useState, useRef, useEffect } from 'react';
import {
  ArrowUpRight,
  Clock,
  Code2,
  Database,
  ExternalLink,
  FolderGit2,
  MoreVertical,
  Rocket,
  Copy,
  Trash2,
} from 'lucide-react';
import type { Project } from '../../types';
import { StatusBadge } from './StatusBadge';

interface ProjectCardProps {
  project: Project;
  onOpenProject: (projectId: string) => void;
  onNavigateToGitHub?: () => void;
  onNavigateToDatabase?: () => void;
  onNavigateToDeployments?: () => void;
  onDuplicateProject?: (projectId: string) => void;
  onDeleteProject?: (projectId: string) => void;
}

export function ProjectCard({
  project,
  onOpenProject,
  onNavigateToGitHub,
  onNavigateToDatabase,
  onNavigateToDeployments,
  onDuplicateProject,
  onDeleteProject,
}: ProjectCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuOpen]);

  const showFeedback = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => setActionNotice(null), 2500);
  };

  // Derive tech badges based on project framework and files
  const techBadges: string[] = [];
  if (project.framework.includes('React')) techBadges.push('React 19');
  if (project.framework.includes('Next.js')) techBadges.push('Next.js');
  if (project.framework.includes('Vite') || project.framework.includes('React')) techBadges.push('Vite');
  techBadges.push('TypeScript');
  if (project.files.some((f) => f.path.includes('supabase') || f.path.includes('sql'))) {
    techBadges.push('PostgreSQL');
  } else {
    techBadges.push('Tailwind v4');
  }

  // Visual thumbnail themes based on previewVariant or project name
  const getThumbnailGradient = () => {
    if (project.previewVariant === 'commerce') {
      return 'from-blue-900/40 via-[#18181B] to-slate-900/60';
    }
    if (project.previewVariant === 'telemetry') {
      return 'from-violet-900/40 via-[#18181B] to-indigo-900/60';
    }
    return 'from-purple-950/40 via-[#18181B] to-emerald-950/30';
  };

  return (
    <div className="group relative rounded-xl bg-[#18181B] border border-zinc-800/80 hover:border-zinc-700/90 transition-all duration-200 flex flex-col justify-between overflow-hidden shadow-lg shadow-black/20 hover:shadow-violet-950/10">
      <div>
        {/* Project Thumbnail / Visual Mockup Header */}
        <div
          onClick={() => onOpenProject(project.id)}
          className={`aspect-[16/9] w-full bg-gradient-to-br ${getThumbnailGradient()} p-4 relative cursor-pointer border-b border-zinc-800/70 overflow-hidden flex flex-col justify-between`}
        >
          {/* Subtle grid pattern background */}
          <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#8B5CF6_1px,transparent_1px)] [background-size:12px_12px] pointer-events-none" />

          {/* Top badges within thumbnail */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-wide text-zinc-400 bg-[#09090B]/80 backdrop-blur-sm px-2 py-0.5 rounded border border-zinc-800/80">
              {project.framework}
            </span>
            <StatusBadge status={project.status} />
          </div>

          {/* Simulated mini IDE / wireframe preview in thumbnail */}
          <div className="relative z-10 rounded-md bg-[#09090B]/90 border border-zinc-800/90 p-2.5 backdrop-blur-md shadow-md space-y-1.5 transition-transform duration-200 group-hover:scale-[1.02]">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="font-mono text-zinc-300 font-medium truncate max-w-[160px]">
                {project.files[0]?.name || 'App.tsx'}
              </span>
              <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                {project.files.length} files
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-1.5 bg-violet-500/40 rounded w-4/5" />
              <div className="h-1.5 bg-blue-500/30 rounded w-3/5" />
              <div className="h-1.5 bg-zinc-700/30 rounded w-1/2" />
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                onClick={() => onOpenProject(project.id)}
                className="font-display text-base font-semibold text-zinc-100 hover:text-violet-300 transition-colors cursor-pointer truncate"
              >
                {project.name}
              </h3>
              <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                {project.description}
              </p>
            </div>

            {/* Three-Dot Action Menu */}
            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((prev) => !prev);
                }}
                aria-label={`Open options for ${project.name}`}
                aria-expanded={menuOpen}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-8 w-48 rounded-xl bg-[#111114] border border-zinc-800 shadow-2xl py-1.5 z-40 text-xs divide-y divide-zinc-800/80 animate-in fade-in-50 zoom-in-95 duration-100"
                >
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenProject(project.id);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 hover:text-white transition-colors text-left"
                    >
                      <Code2 className="w-3.5 h-3.5 text-violet-400" />
                      <span>Open in AI Builder</span>
                    </button>
                    {onNavigateToGitHub && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigateToGitHub();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-zinc-800/80 hover:text-white transition-colors text-left"
                      >
                        <FolderGit2 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>GitHub Repository</span>
                      </button>
                    )}
                    {onNavigateToDatabase && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigateToDatabase();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-zinc-800/80 hover:text-white transition-colors text-left"
                      >
                        <Database className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Database Studio</span>
                      </button>
                    )}
                    {onNavigateToDeployments && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigateToDeployments();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-zinc-800/80 hover:text-white transition-colors text-left"
                      >
                        <Rocket className="w-3.5 h-3.5 text-blue-400" />
                        <span>Stage Deployment</span>
                      </button>
                    )}
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        if (onDuplicateProject) {
                          onDuplicateProject(project.id);
                        }
                        showFeedback(`Cloned workspace "${project.name}"`);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-zinc-800/80 hover:text-white transition-colors text-left"
                    >
                      <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Duplicate Project</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        if (onDeleteProject) {
                          onDeleteProject(project.id);
                        } else {
                          showFeedback('Project preserved in safety mode');
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-rose-400 hover:bg-rose-500/10 transition-colors text-left"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>Delete Project</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Technology Badges */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {techBadges.map((badge) => (
              <span
                key={badge}
                className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-[#111114] border border-zinc-800/90 text-zinc-400"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-5 py-3.5 border-t border-zinc-800/80 bg-[#141417] flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] truncate">
          <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
          <span className="truncate">{project.updatedAt}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenProject(project.id)}
          className="inline-flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform"
        >
          <span>Open Workspace</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Action Notification Toast */}
      {actionNotice && (
        <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-violet-950/90 border border-violet-500/50 text-[11px] text-violet-200 text-center shadow-lg animate-in fade-in duration-150 z-20">
          {actionNotice}
        </div>
      )}
    </div>
  );
}
