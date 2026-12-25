import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Orbit,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { Project } from '../../types';
import type { CameraPreset } from './OrbitalCommandCanvas';
import { useSpaceMotion } from './SpaceBackdrop';
import { StatusBadge } from '../ui/StatusBadge';

const LazyOrbitalCommandCanvas = lazy(() => import('./OrbitalCommandCanvas'));

interface OrbitalErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

class OrbitalErrorBoundary extends Component<OrbitalErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export interface OrbitalCommandViewportProps {
  projects: Project[];
  liveDeploymentsCount: number;
  totalDeploymentsCount: number;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
}

export function OrbitalCommandViewport({
  projects,
  liveDeploymentsCount,
  totalDeploymentsCount,
  onOpenProject,
  onCreateProject,
}: OrbitalCommandViewportProps) {
  const { paused, togglePaused } = useSpaceMotion();
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id ?? null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [resetSignal, setResetSignal] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (projects.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !projects.some((p) => p.id === selectedId)) {
      setSelectedId(projects[0].id);
    }
  }, [projects, selectedId]);

  const selectedProject = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const canvasFallback = (
    <div className="w-full h-full flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(66,185,255,0.14)_0%,rgba(8,12,30,0.45)_65%,transparent_100%)]">
      <div className="w-28 h-28 rounded-full bg-[radial-gradient(circle_at_30%_28%,rgba(125,211,252,0.4),rgba(130,87,255,0.28)_48%,rgba(6,10,26,0.94)_80%)] border border-[#42B9FF]/30 shadow-[0_0_50px_rgba(66,185,255,0.18)]" />
    </div>
  );

  return (
    <section
      aria-label="Orbital workspace view"
      className="pf-holo-surface rounded-2xl overflow-hidden relative"
    >
      {/* Compact Header Strip */}
      <div className="px-5 py-3 border-b border-[#6EA8FF]/16 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#42B9FF]/20 to-[#8257FF]/22 border border-[#42B9FF]/35 flex items-center justify-center shrink-0">
            <Orbit className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Orbital Workspace View
            </h2>
            <p className="text-[11px] text-[#B6BFE3] truncate tabular-nums">
              {projects.length} {projects.length === 1 ? 'project' : 'projects'} in orbit ·{' '}
              {liveDeploymentsCount}/{totalDeploymentsCount} deployments live
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {expanded && (
            <>
              <div
                role="group"
                aria-label="Camera preset"
                className="hidden sm:flex items-center p-0.5 rounded-lg bg-[#040714]/80 border border-[#6EA8FF]/18"
              >
                {(['overview', 'horizon', 'close'] as CameraPreset[]).map((preset) => {
                  const active = cameraPreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCameraPreset(preset)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#42B9FF]/20 text-white border border-[#42B9FF]/40'
                          : 'text-[#A9B5DC] hover:text-white border border-transparent'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setCameraPreset('overview');
                  setResetSignal((n) => n + 1);
                }}
                title="Reset camera view"
                aria-label="Reset camera view"
                className="p-1.5 rounded-lg bg-[#040714]/80 border border-[#6EA8FF]/18 text-[#B6BFE3] hover:text-white hover:border-[#42B9FF]/45 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={togglePaused}
                title={paused ? 'Resume 3D motion' : 'Pause 3D motion'}
                aria-label={paused ? 'Resume 3D motion' : 'Pause 3D motion'}
                className="p-1.5 rounded-lg bg-[#040714]/80 border border-[#6EA8FF]/18 text-[#B6BFE3] hover:text-white hover:border-[#42B9FF]/45 transition-colors"
              >
                {paused ? (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse orbital view' : 'Expand orbital view'}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#040714]/80 border border-[#6EA8FF]/18 text-[#B6BFE3] hover:text-white hover:border-[#42B9FF]/45 transition-colors whitespace-nowrap"
          >
            <span>{expanded ? 'Collapse' : 'Expand'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Interactive 3D Viewport */}
          <div className="lg:col-span-8 relative h-[280px] sm:h-[330px] overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(26,40,94,0.34)_0%,rgba(4,7,20,0.65)_72%,rgba(4,7,20,0.88)_100%)]">
            {mounted ? (
              <OrbitalErrorBoundary fallback={canvasFallback}>
                <Suspense fallback={canvasFallback}>
                  <LazyOrbitalCommandCanvas
                    projects={projects}
                    selectedProjectId={selectedId}
                    cameraPreset={cameraPreset}
                    resetSignal={resetSignal}
                    paused={paused}
                    onSelectProject={(id) => setSelectedId(id)}
                  />
                </Suspense>
              </OrbitalErrorBoundary>
            ) : (
              canvasFallback
            )}

            <div className="absolute bottom-3 left-4 pointer-events-none text-[11px] font-mono text-[#A9B5DC]/85">
              Drag to orbit · Click any node to focus
            </div>
          </div>

          {/* Focused Project Inspector & Keyboard Switcher */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#6EA8FF]/16 p-5 flex flex-col justify-between gap-4 bg-[#060A1D]/78">
            {selectedProject ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-[#42B9FF] truncate">
                      {selectedProject.framework}
                    </div>
                    <h3 className="font-display text-base font-semibold text-white truncate mt-0.5">
                      {selectedProject.name}
                    </h3>
                  </div>
                  <StatusBadge status={selectedProject.status} />
                </div>

                <p className="text-xs text-[#B6BFE3] line-clamp-2 leading-relaxed">
                  {selectedProject.description}
                </p>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono">
                  <div className="rounded-lg bg-[#0B122C]/90 border border-[#6EA8FF]/16 px-3 py-2">
                    <div className="text-[#8FA0CC]">Files</div>
                    <div className="text-white font-semibold tabular-nums mt-0.5">
                      {typeof selectedProject.fileCount === 'number'
                        ? selectedProject.fileCount
                        : selectedProject.files.length}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0B122C]/90 border border-[#6EA8FF]/16 px-3 py-2">
                    <div className="text-[#8FA0CC]">Updated</div>
                    <div className="text-white font-semibold truncate mt-0.5">
                      {selectedProject.updatedAt}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenProject(selectedProject.id)}
                  className="btn-purple-gradient w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  <span>Open Workspace</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="space-y-3 my-auto text-center">
                <p className="text-sm font-semibold text-white">No projects in orbit yet</p>
                <p className="text-xs text-[#B6BFE3]">
                  Create your first workspace to track it inside the orbital view.
                </p>
                <button
                  type="button"
                  onClick={onCreateProject}
                  className="btn-purple-gradient px-4 py-2 text-xs font-semibold rounded-xl"
                >
                  New Project
                </button>
              </div>
            )}

            {/* Accessible Keyboard Project Selector Strip */}
            {projects.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-[#6EA8FF]/14">
                <div className="text-[11px] font-medium text-[#8FA0CC]">
                  Select project node
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {projects.slice(0, 10).map((proj) => {
                    const active = proj.id === selectedProject?.id;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => setSelectedId(proj.id)}
                        aria-pressed={active}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors truncate max-w-[140px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF] ${
                          active
                            ? 'bg-[#42B9FF]/20 border-[#42B9FF]/50 text-white'
                            : 'bg-[#080E24]/85 border-[#6EA8FF]/16 text-[#B6BFE3] hover:text-white hover:border-[#8257FF]/45'
                        }`}
                      >
                        {proj.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
