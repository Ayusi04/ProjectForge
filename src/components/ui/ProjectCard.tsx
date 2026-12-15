import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUpRight,
  Clock,
  Code2,
  Database,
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

  const getThumbnailGradient = () => {
    if (project.previewVariant === 'commerce') {
      return 'from-[#2A1458] via-[#151A36] to-[#080B14]';
    }
    if (project.previewVariant === 'telemetry') {
      return 'from-[#0E2A47] via-[#131936] to-[#080B14]';
    }
    return 'from-[#241547] via-[#101525] to-[#080B14]';
  };

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ type: 'spring', stiffness: 350, damping: 26 }}
      className="group relative rounded-2xl bg-[#101525]/85 backdrop-blur-xl border border-[#8B5CF6]/20 hover:border-[#38BDF8]/45 transition-colors duration-300 flex flex-col justify-between overflow-hidden shadow-[0_14px_35px_-12px_rgba(0,0,0,0.65)] hover:shadow-[0_18px_45px_-10px_rgba(139,92,246,0.28)]"
    >
      <div>
        {/* Project Thumbnail */}
        <div
          onClick={() => onOpenProject(project.id)}
          className={`aspect-[16/9] w-full bg-gradient-to-br ${getThumbnailGradient()} p-4 relative cursor-pointer border-b border-white/[0.08] overflow-hidden flex flex-col justify-between`}
        >
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#8B5CF6_1px,transparent_1px)] [background-size:12px_12px] pointer-events-none" />
          <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#8B5CF6]/20 blur-2xl pointer-events-none group-hover:bg-[#38BDF8]/25 transition-colors duration-300" />

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-wide text-slate-200 bg-[#080B14]/85 backdrop-blur-md px-2.5 py-0.5 rounded-md border border-[#8B5CF6]/30 shadow">
              {project.framework}
            </span>
            <StatusBadge status={project.status} />
          </div>

          <div className="relative z-10 rounded-xl bg-[#080B14]/90 border border-white/[0.08] group-hover:border-[#8B5CF6]/35 p-3 backdrop-blur-md shadow-md space-y-1.5 transition-all duration-300 group-hover:scale-[1.02]">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="font-mono font-medium truncate max-w-[160px] text-slate-100">
                {project.files[0]?.name || 'App.tsx'}
              </span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {project.files.length} files
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-1.5 bg-gradient-to-r from-[#8B5CF6]/70 to-[#38BDF8]/50 rounded-full w-4/5" />
              <div className="h-1.5 bg-gradient-to-r from-[#38BDF8]/45 to-[#8B5CF6]/30 rounded-full w-3/5" />
              <div className="h-1.5 bg-slate-700/60 rounded-full w-1/2" />
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                onClick={() => onOpenProject(project.id)}
                className="font-display text-base font-semibold text-white group-hover:text-[#38BDF8] transition-colors cursor-pointer truncate"
              >
                {project.name}
              </h3>
              <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                {project.description}
              </p>
            </div>

            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((prev) => !prev);
                }}
                aria-label={`Open options for ${project.name}`}
                aria-expanded={menuOpen}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -4 }}
                    transition={{ duration: 0.14 }}
                    role="menu"
                    className="absolute right-0 top-9 w-48 rounded-xl bg-[#080B14]/95 backdrop-blur-xl border border-[#8B5CF6]/30 shadow-2xl py-1.5 z-40 text-xs divide-y divide-white/[0.08]"
                  >
                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenProject(project.id);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-200 hover:bg-[#8B5CF6]/15 hover:text-[#38BDF8] transition-colors text-left"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#8B5CF6]" />
                        <span>Open in AI Builder</span>
                      </button>
                      {onNavigateToGitHub && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onNavigateToGitHub();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                        >
                          <FolderGit2 className="w-3.5 h-3.5 text-slate-400" />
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
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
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
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                        >
                          <Rocket className="w-3.5 h-3.5 text-[#38BDF8]" />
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
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                      >
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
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
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Technology Badges */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {techBadges.map((badge) => (
              <span
                key={badge}
                className="px-2 py-0.5 rounded-md text-[10px] font-mono font-medium bg-[#080B14]/80 border border-white/[0.08] text-slate-300"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-5 py-3.5 border-t border-white/[0.07] bg-[#080B14]/55 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-400 text-[11px] truncate">
          <Clock className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" aria-hidden="true" />
          <span className="truncate">{project.updatedAt}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenProject(project.id)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#8B5CF6] group-hover:text-[#38BDF8] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Workspace</span>
          <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
        </button>
      </div>

      {actionNotice && (
        <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-[#101525]/95 border border-[#8B5CF6]/50 text-[11px] text-violet-200 text-center shadow-lg z-20">
          {actionNotice}
        </div>
      )}
    </motion.div>
  );
}
