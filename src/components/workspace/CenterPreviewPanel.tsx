import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { bundleWorkspacePreview } from '../../services/previewService';
import type { Project } from '../../types';

interface CenterPreviewPanelProps {
  project: Project;
  previewRevision: number;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export function CenterPreviewPanel({
  project,
  previewRevision,
  isFullscreen,
  onToggleFullscreen,
}: CenterPreviewPanelProps) {
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [isBundling, setIsBundling] = useState(true);
  const [bundleHtml, setBundleHtml] = useState<string>('');
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [entryPath, setEntryPath] = useState<string | null>(null);
  const [manualSeed, setManualSeed] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const runPreviewBundle = useCallback(async () => {
    setIsBundling(true);
    setBundleError(null);
    setRuntimeError(null);

    const result = await bundleWorkspacePreview(project.files);
    if (!result.ok || !result.html) {
      setBundleError(result.error ?? 'Failed to compile React preview.');
      setBundleHtml('');
      setEntryPath(result.entryPath ?? null);
    } else {
      setBundleHtml(result.html);
      setEntryPath(result.entryPath ?? null);
    }
    setIsBundling(false);
  }, [project.files]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      runPreviewBundle();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [project.id, previewRevision, manualSeed, runPreviewBundle]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as { type?: string; message?: string };
      if (data?.type === 'pf-preview-error') {
        setRuntimeError(data.message || 'Unhandled preview runtime error.');
      } else if (data?.type === 'pf-preview-ready') {
        setRuntimeError(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const frameWidthClass =
    viewport === 'desktop'
      ? 'w-full'
      : viewport === 'tablet'
        ? 'w-full max-w-[768px]'
        : 'w-full max-w-[390px]';

  return (
    <section
      aria-label="Live application preview"
      className="flex flex-col h-full bg-[#09090B] min-h-0"
    >
      {/* Preview Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-zinc-800/80 bg-[#0D0D10] flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Viewport Controls */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09090B] border border-zinc-800/80">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            aria-label="Desktop preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'desktop' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('tablet')}
            aria-label="Tablet preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'tablet' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            aria-label="Mobile preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'mobile' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Preview URL */}
        <div className="flex-1 min-w-[140px] max-w-md px-3 py-1 rounded-md bg-[#09090B] border border-zinc-800/80 text-xs font-mono text-zinc-400 truncate flex items-center justify-between gap-2">
          <span className="truncate">{project.previewUrl}</span>
          {entryPath && (
            <span className="text-[10px] text-zinc-500 shrink-0 hidden sm:inline">
              {entryPath}
            </span>
          )}
        </div>

        {/* Refresh & Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setManualSeed((s) => s + 1)}
            aria-label="Refresh preview"
            title="Refresh sandbox preview"
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBundling ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Sandbox Info Bar */}
      <div className="px-3.5 py-1.5 border-b border-zinc-800/60 bg-[#0B0B0E] flex items-center justify-between gap-2 text-[11px] text-zinc-500 shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80" aria-hidden="true" />
          <span>Isolated React sandbox (React + Tailwind CSS + Lucide)</span>
        </span>
        {isBundling && (
          <span className="inline-flex items-center gap-1.5 text-violet-400">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            <span>Bundling...</span>
          </span>
        )}
      </div>

      {/* Runtime / Bundle Error Banner */}
      {(bundleError || runtimeError) && (
        <div className="m-3 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 space-y-1.5 shrink-0">
          <div className="flex items-center gap-2 font-medium text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{bundleError ? 'Preview Build Error' : 'Preview Runtime Error'}</span>
          </div>
          <pre className="font-mono text-[11px] whitespace-pre-wrap text-rose-200/90 max-h-36 overflow-y-auto">
            {bundleError || runtimeError}
          </pre>
        </div>
      )}

      {/* Sandboxed Iframe Viewport */}
      <div className="flex-1 overflow-auto p-3 md:p-5 flex justify-center items-stretch bg-[#070709] min-h-0">
        <div
          className={`${frameWidthClass} h-full min-h-[420px] rounded-xl bg-[#09090B] border border-zinc-800/90 overflow-hidden shadow-xl transition-all duration-150 flex flex-col`}
        >
          {isBundling && !bundleHtml ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-xs text-zinc-400 p-8">
              <Loader2 className="w-5 h-5 text-violet-400 animate-spin" aria-hidden="true" />
              <span>Bundling workspace React components...</span>
            </div>
          ) : bundleHtml ? (
            <iframe
              ref={iframeRef}
              key={`${project.id}_${manualSeed}_${bundleHtml.length}`}
              title={`Preview for ${project.name}`}
              sandbox="allow-scripts"
              srcDoc={bundleHtml}
              className="w-full h-full flex-1 border-0 bg-[#09090B]"
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-zinc-500">
              Fix the preview build error above or click Refresh to re-bundle supported React files.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
