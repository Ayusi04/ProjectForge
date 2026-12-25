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
  onRenameProject?: (project: Project) => void;
  onDuplicateProject?: (projectId: string) => Promise<{ ok: boolean; error?: string } | void> | void;
  onDeleteProject?: (projectId: string) => void;
}

export function ProjectCard({
  project,
  onOpenProject,
  onNavigateToGitHub,
  onNavigateToDatabase,
  onNavigateToDeployments,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
}: ProjectCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
  const menuRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const trackedFileCount =
    typeof project.fileCount === 'number' ? project.fileCount : project.files.length;

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 4.5, ry: px * 5.0 });
  };

  const resetCardTilt = () => setTilt({ rx: 0, ry: 0 });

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

  const techTags: string[] = [];
  if (project.framework.includes('React')) techTags.push('React 19');
  if (project.framework.includes('Next.js')) techTags.push('Next.js');
  if (project.framework.includes('Vite') || project.framework.includes('React')) techTags.push('Vite');
  techTags.push('TypeScript');
  if (project.files.some((f) => f.path.includes('supabase') || f.path.includes('sql'))) {
    techTags.push('PostgreSQL');
  } else {
    techTags.push('Tailwind v4');
  }

  const getThumbnailGradient = () => {
    if (project.previewVariant === 'commerce') {
      return 'from-[#182154] via-[#0B1230] to-[#040714]';
    }
    if (project.previewVariant === 'telemetry') {
      return 'from-[#0D2B59] via-[#0A1330] to-[#040714]';
    }
    return 'from-[#1C1B54] via-[#0B1230] to-[#040714]';
  };

  return (
    <motion.div
      ref={cardRef}
      onPointerMove={handleCardPointerMove}
      onPointerLeave={resetCardTilt}
      animate={{
        rotateX: tilt.rx,
        rotateY: tilt.ry,
      }}
      whileHover={{ y: -4 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      style={{ transformPerspective: 960 }}
      className="pf-depth-card group relative rounded-2xl bg-[linear-gradient(160deg,rgba(12,19,46,0.86)_0%,rgba(6,10,26,0.9)_100%)] border border-[#6EA8FF]/18 hover:border-[#42B9FF]/50 transition-colors duration-300 flex flex-col justify-between overflow-hidden shadow-[0_18px_42px_-16px_rgba(2,5,16,0.88)] hover:shadow-[0_22px_50px_-14px_rgba(4,10,32,0.95),0_0_28px_-10px_rgba(66,185,255,0.34)]"
    >
      <div>
        {/* Project Preview Thumbnail */}
        <div
          onClick={() => onOpenProject(project.id)}
          className={`aspect-[16/9] w-full bg-gradient-to-br ${getThumbnailGradient()} p-4 relative cursor-pointer border-b border-[#6EA8FF]/16 overflow-hidden flex flex-col justify-between`}
        >
          <div className="pf-grid-pattern absolute inset-0 opacity-40 pointer-events-none" />
          <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#42B9FF]/16 blur-2xl pointer-events-none group-hover:bg-[#8257FF]/28 transition-colors duration-300" />
          <div className="absolute -bottom-12 -left-10 w-28 h-28 rounded-full bg-[#8257FF]/18 blur-2xl pointer-events-none group-hover:bg-[#42B9FF]/22 transition-colors duration-300" />

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] tracking-wide text-[#DCE4FF]">
              {project.framework}
            </span>
            <StatusBadge status={project.status} />
          </div>

          <div className="relative z-10 rounded-xl bg-[#04081A]/90 border border-[#6EA8FF]/22 group-hover:border-[#42B9FF]/45 p-3 shadow-md space-y-2 transition-all duration-300 group-hover:scale-[1.015]">
            <div className="flex items-center justify-between text-[11px] text-[#DCE4FF]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#42B9FF] shrink-0" />
                <span className="font-mono font-medium truncate max-w-[140px] text-white">
                  {project.files[0]?.name || 'App.tsx'}
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#B6A8D9] tabular-nums shrink-0">
                {trackedFileCount} {trackedFileCount === 1 ? 'file' : 'files'}
              </span>
            </div>

            {project.previewVariant === 'telemetry' ? (
              <div className="flex items-end gap-1.5 h-7 pt-1">
                {[38, 62, 48, 84, 68, 95, 74].map((h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}%` }}
                    className="flex-1 rounded-sm bg-gradient-to-t from-[#8257FF]/70 to-[#42B9FF]/80 opacity-85"
                  />
                ))}
              </div>
            ) : project.previewVariant === 'commerce' ? (
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                {[0, 1, 2].map((cell) => (
                  <div
                    key={cell}
                    className="h-6 rounded-md bg-[#1A1432] border border-[#8257FF]/25 flex items-center justify-between px-1.5"
                  >
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#42B9FF]/45" />
                    <span className="w-4 h-1 rounded-full bg-[#C4B5FD]/50" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="h-1.5 bg-gradient-to-r from-[#8257FF]/80 to-[#42B9FF]/60 rounded-full w-4/5" />
                <div className="h-1.5 bg-gradient-to-r from-[#42B9FF]/45 to-[#8257FF]/30 rounded-full w-3/5" />
                <div className="h-1.5 bg-[#8257FF]/22 rounded-full w-1/2" />
              </div>
            )}
          </div>
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                onClick={() => onOpenProject(project.id)}
                className="font-display text-base font-semibold text-white group-hover:text-[#42B9FF] transition-colors cursor-pointer truncate"
              >
                {project.name}
              </h3>
              <p className="text-xs text-[#B6A8D9] mt-1 line-clamp-2 leading-relaxed">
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
                className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-white hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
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
                    className="absolute right-0 top-9 w-48 rounded-xl bg-[#17102B]/98 backdrop-blur-xl border border-[#8257FF]/35 shadow-2xl py-1.5 z-40 text-xs divide-y divide-white/[0.08]"
                  >
                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenProject(project.id);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[#DCD4F5] hover:bg-[#8257FF]/20 hover:text-white transition-colors text-left"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#8257FF]" />
                        <span>Open in AI Builder</span>
                      </button>
                      {onNavigateToGitHub && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onNavigateToGitHub();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[#B6A8D9] hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                        >
                          <FolderGit2 className="w-3.5 h-3.5 text-[#B6A8D9]" />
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
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[#B6A8D9] hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                        >
                          <Database className="w-3.5 h-3.5 text-[#42B9FF]" />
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
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[#B6A8D9] hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                        >
                          <Rocket className="w-3.5 h-3.5 text-[#42B9FF]" />
                          <span>Stage Deployment</span>
                        </button>
                      )}
                    </div>

                    <div className="py-1">
                      {onRenameProject && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onRenameProject(project);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[#B6A8D9] hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                        >
                          <Code2 className="w-3.5 h-3.5 text-[#C4B5FD]" />
                          <span>Rename / Details</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={duplicating}
                        onClick={() => {
                          setMenuOpen(false);
                          if (!onDuplicateProject) return;
                          setDuplicating(true);
                          void Promise.resolve(onDuplicateProject(project.id))
                            .then((res) => {
                              if (res && typeof res === 'object' && !res.ok) {
                                showFeedback(res.error || 'Failed to duplicate project.');
                              } else {
                                showFeedback(`Cloned workspace "${project.name}"`);
                              }
                            })
                            .catch((err) => {
                              showFeedback(
                                err instanceof Error ? err.message : 'Failed to duplicate project.'
                              );
                            })
                            .finally(() => setDuplicating(false));
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[#B6A8D9] hover:bg-white/[0.06] hover:text-white transition-colors text-left disabled:opacity-50"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#B6A8D9]" />
                        <span>{duplicating ? 'Duplicating...' : 'Duplicate Project'}</span>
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
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[#B6A8D9] hover:text-white hover:bg-[#8257FF]/20 transition-colors text-left"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#C4B5FD]" />
                        <span>Delete Project</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Technology Metadata (Clean unboxed typography) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-mono text-[#B6A8D9]">
            {techTags.map((tag, idx) => (
              <span key={tag} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true" className="text-[#8257FF]/50">·</span>}
                <span>{tag}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-5 py-3.5 border-t border-[#8257FF]/15 bg-[#080817]/45 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-[#B6A8D9] text-[11px] truncate">
          <Clock className="w-3.5 h-3.5 text-[#8257FF] shrink-0" aria-hidden="true" />
          <span className="truncate">{project.updatedAt}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenProject(project.id)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#C4B5FD] group-hover:text-[#42B9FF] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Workspace</span>
          <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
        </button>
      </div>

      {actionNotice && (
        <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-[#17102B]/95 border border-[#8257FF]/50 text-[11px] text-white text-center shadow-lg z-20">
          {actionNotice}
        </div>
      )}
    </motion.div>
  );
}
