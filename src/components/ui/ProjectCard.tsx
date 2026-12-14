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

  // Cinematic dark-red thumbnail gradients
  const getThumbnailGradient = () => {
    if (project.previewVariant === 'commerce') {
      return 'from-[#3A0A0A] via-[#1A0B0B] to-[#101010]';
    }
    if (project.previewVariant === 'telemetry') {
      return 'from-[#420A10] via-[#171313] to-[#0E0505]';
    }
    return 'from-[#2B0808] via-[#171313] to-[#120505]';
  };

  return (
    <div className="group relative rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.45)] transition-all duration-300 flex flex-col justify-between overflow-hidden shadow-lg shadow-black/40 hover:shadow-[0_0_30px_rgba(255,32,32,0.18)] hover:-translate-y-0.5">
      <div>
        {/* Project Thumbnail with subtle animated red lighting */}
        <div
          onClick={() => onOpenProject(project.id)}
          className={`aspect-[16/9] w-full bg-gradient-to-br ${getThumbnailGradient()} p-4 relative cursor-pointer border-b border-[rgba(255,50,50,0.12)] overflow-hidden flex flex-col justify-between`}
        >
          {/* Subtle red dot matrix */}
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#FF2020_1px,transparent_1px)] [background-size:12px_12px] pointer-events-none" />

          {/* Ambient red glow blob inside card thumbnail */}
          <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-[#FF2020]/15 blur-xl pointer-events-none group-hover:bg-[#FF2020]/25 transition-all duration-300" />

          {/* Top badges within thumbnail */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-wide text-zinc-300 bg-[#080808]/85 backdrop-blur-md px-2 py-0.5 rounded border border-[rgba(255,50,50,0.25)] shadow">
              {project.framework}
            </span>
            <StatusBadge status={project.status} />
          </div>

          {/* Simulated mini IDE code frame */}
          <div className="relative z-10 rounded-lg bg-[#080808]/90 border border-[rgba(255,50,50,0.25)] p-2.5 backdrop-blur-md shadow-md space-y-1.5 transition-transform duration-300 group-hover:scale-[1.02]">
            <div className="flex items-center justify-between text-[11px] text-zinc-300">
              <span className="font-mono font-medium truncate max-w-[160px] text-zinc-200">
                {project.files[0]?.name || 'App.tsx'}
              </span>
              <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums">
                {project.files.length} files
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-1.5 bg-gradient-to-r from-[#FF2020]/60 to-[#DC143C]/40 rounded w-4/5" />
              <div className="h-1.5 bg-gradient-to-r from-[#DC143C]/40 to-[#8B0000]/30 rounded w-3/5" />
              <div className="h-1.5 bg-zinc-800/60 rounded w-1/2" />
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                onClick={() => onOpenProject(project.id)}
                className="font-display text-base font-semibold text-white hover:text-[#FF4D4D] transition-colors cursor-pointer truncate"
              >
                {project.name}
              </h3>
              <p className="text-xs text-[#A1A1AA] mt-1 line-clamp-2 leading-relaxed">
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
                className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[rgba(255,32,32,0.1)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2020]"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-8 w-48 rounded-xl bg-[#101010] border border-[rgba(255,50,50,0.25)] shadow-2xl py-1.5 z-40 text-xs divide-y divide-[rgba(255,50,50,0.15)] animate-in fade-in-50 zoom-in-95 duration-100"
                >
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenProject(project.id);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-200 hover:bg-[rgba(255,32,32,0.12)] hover:text-[#FF4D4D] transition-colors text-left"
                    >
                      <Code2 className="w-3.5 h-3.5 text-[#FF2020]" />
                      <span>Open in AI Builder</span>
                    </button>
                    {onNavigateToGitHub && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigateToGitHub();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-[rgba(255,32,32,0.12)] hover:text-white transition-colors text-left"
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
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-[rgba(255,32,32,0.12)] hover:text-white transition-colors text-left"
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
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-[rgba(255,32,32,0.12)] hover:text-white transition-colors text-left"
                      >
                        <Rocket className="w-3.5 h-3.5 text-[#FF4D4D]" />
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
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-zinc-300 hover:bg-[rgba(255,32,32,0.12)] hover:text-white transition-colors text-left"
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
                          showFeedback('Project preserved');
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-rose-400 hover:bg-rose-500/15 transition-colors text-left"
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
                className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-[#101010] border border-[rgba(255,50,50,0.15)] text-[#A1A1AA]"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-5 py-3.5 border-t border-[rgba(255,50,50,0.15)] bg-[#120E0E] flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-[#A1A1AA] text-[11px] truncate">
          <Clock className="w-3.5 h-3.5 text-[#FF2020]/70 shrink-0" aria-hidden="true" />
          <span className="truncate">{project.updatedAt}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenProject(project.id)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF4D4D] hover:text-[#FF2020] transition-colors whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform"
        >
          <span>Open Workspace</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Action Notification Toast */}
      {actionNotice && (
        <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-[#2A0505]/95 border border-[#FF2020]/60 text-[11px] text-red-200 text-center shadow-lg animate-in fade-in duration-150 z-20">
          {actionNotice}
        </div>
      )}
    </div>
  );
}
