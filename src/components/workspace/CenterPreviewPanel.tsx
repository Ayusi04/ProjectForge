import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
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
import type { CloudWorkspaceSession, CloudWorkspaceStatus, Project } from '../../types';

interface CenterPreviewPanelProps {
  project: Project;
  previewRevision: number;
  cloudSession: CloudWorkspaceSession | null;
  cloudStatus: CloudWorkspaceStatus;
  cloudConfigured: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';
type PreviewMode = 'sandbox' | 'cloud';

export function CenterPreviewPanel({
  project,
  previewRevision,
  cloudSession,
  cloudStatus,
  cloudConfigured,
  isFullscreen,
  onToggleFullscreen,
}: CenterPreviewPanelProps) {
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('sandbox');
  const [isBundling, setIsBundling] = useState(true);
  const [bundleHtml, setBundleHtml] = useState<string>('');
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [entryPath, setEntryPath] = useState<string | null>(null);
  const [manualSeed, setManualSeed] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (cloudStatus === 'running' && cloudSession?.previewUrl) {
      setPreviewMode('cloud');
    } else if (project.framework === 'Node.js' && cloudConfigured) {
      setPreviewMode('cloud');
    }
  }, [cloudStatus, cloudSession?.previewUrl, project.framework, cloudConfigured]);

  const runPreviewBundle = useCallback(async () => {
    if (previewMode === 'cloud') {
      setIsBundling(false);
      return;
    }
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
  }, [project.files, previewMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      runPreviewBundle();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [project.id, previewRevision, manualSeed, previewMode, runPreviewBundle]);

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

  const activeUrl =
    previewMode === 'cloud' && cloudSession?.previewUrl
      ? cloudSession.previewUrl
      : project.previewUrl;

  return (
    <section
      aria-label="Live application preview"
      className="flex flex-col h-full bg-[#080808] min-h-0"
    >
      {/* Preview Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-[rgba(255,50,50,0.15)] bg-[#101010] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {/* Viewport Controls */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#080808] border border-[rgba(255,50,50,0.15)]">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            aria-label="Desktop preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'desktop' ? 'bg-red-500/20 text-red-200 border border-red-500/40 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('tablet')}
            aria-label="Tablet preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'tablet' ? 'bg-red-500/20 text-red-200 border border-red-500/40 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            aria-label="Mobile preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'mobile' ? 'bg-red-500/20 text-red-200 border border-red-500/40 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Preview URL */}
        <div className="flex-1 min-w-[120px] max-w-md px-3 py-1 rounded-md bg-[#080808] border border-[rgba(255,50,50,0.15)] text-xs font-mono text-zinc-400 truncate flex items-center justify-between gap-2">
          <span className="truncate">{activeUrl}</span>
          {previewMode === 'sandbox' && entryPath && (
            <span className="text-[10px] text-zinc-500 shrink-0 hidden sm:inline">
              {entryPath}
            </span>
          )}
        </div>

        {/* Preview Mode Toggle, Refresh & Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center p-0.5 rounded-md bg-[#080808] border border-[rgba(255,50,50,0.15)]">
            <button
              type="button"
              onClick={() => setPreviewMode('sandbox')}
              className={`px-2 py-1 text-[10px] font-medium rounded transition-colors ${
                previewMode === 'sandbox'
                  ? 'bg-red-500/20 text-red-200 border border-red-500/40 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              React Sandbox
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('cloud')}
              className={`px-2 py-1 text-[10px] font-medium rounded transition-colors ${
                previewMode === 'cloud'
                  ? 'bg-red-500/20 text-red-200 border border-red-500/40 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Cloud URL
            </button>
          </div>

          <button
            type="button"
            onClick={() => setManualSeed((s) => s + 1)}
            aria-label="Refresh preview"
            title="Refresh preview"
            className="p-1.5 rounded-md text-zinc-400 hover:text-red-300 hover:bg-[#171313] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBundling ? 'animate-spin text-red-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            className="p-1.5 rounded-md text-zinc-400 hover:text-red-300 hover:bg-[#171313] transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Mode Info Bar */}
      <div className="px-3.5 py-1.5 border-b border-[rgba(255,50,50,0.12)] bg-[#0C0C0F] flex items-center justify-between gap-2 text-[11px] text-zinc-500 shrink-0">
        {previewMode === 'cloud' ? (
          <span className="inline-flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-red-400/80" aria-hidden="true" />
            <span>
              {cloudStatus === 'running' && cloudSession?.previewUrl
                ? `Cloud container active (${cloudSession.providerId.toUpperCase()})`
                : 'Cloud container preview requires an active cloud sandbox dev server'}
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80" aria-hidden="true" />
            <span>Isolated React sandbox (React + Tailwind CSS + Lucide)</span>
          </span>
        )}
        {isBundling && previewMode === 'sandbox' && (
          <span className="inline-flex items-center gap-1.5 text-red-400">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            <span>Bundling...</span>
          </span>
        )}
      </div>

      {/* Runtime / Bundle Error Banner */}
      {previewMode === 'sandbox' && (bundleError || runtimeError) && (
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

      {/* Viewport Canvas */}
      <div className="flex-1 overflow-auto p-3 md:p-5 flex justify-center items-stretch bg-[#080808] min-h-0">
        <div
          className={`${frameWidthClass} h-full min-h-[380px] rounded-xl bg-[#080808] border border-[rgba(255,50,50,0.18)] overflow-hidden shadow-[0_0_35px_rgba(255,32,32,0.06)] transition-all duration-150 flex flex-col`}
        >
          {previewMode === 'cloud' ? (
            cloudStatus === 'running' && cloudSession?.previewUrl ? (
              <iframe
                key={`${cloudSession.previewUrl}_${manualSeed}`}
                title={`Cloud Preview for ${project.name}`}
                src={cloudSession.previewUrl}
                sandbox="allow-scripts allow-forms allow-popups"
                className="w-full h-full flex-1 border-0 bg-[#080808]"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <Cloud className="w-8 h-8 text-zinc-600" aria-hidden="true" />
                <div className="space-y-1.5 max-w-sm">
                  <p className="text-sm font-medium text-zinc-200">
                    {cloudConfigured
                      ? 'Cloud Container Preview Not Running'
                      : 'Cloud Execution Not Configured (Optional)'}
                  </p>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    {cloudConfigured
                      ? `Start an isolated cloud container in the runtime bar above and run the dev server to preview ${project.framework} projects on a live container URL.`
                      : 'E2B and Daytona are optional cloud container providers and can be configured later. Use React Sandbox to preview UI components independently.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewMode('sandbox')}
                  className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#171313] border border-[rgba(255,50,50,0.2)] hover:border-red-500/50 hover:text-red-300 rounded-md transition-colors"
                >
                  Switch to React Sandbox
                </button>
              </div>
            )
          ) : isBundling && !bundleHtml ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-xs text-zinc-400 p-8">
              <Loader2 className="w-5 h-5 text-red-500 animate-spin" aria-hidden="true" />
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
