import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Cloud,
  ExternalLink,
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
  const [sandboxBlobUrl, setSandboxBlobUrl] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (previewMode !== 'sandbox' || !bundleHtml) {
      setSandboxBlobUrl(null);
      return;
    }
    const blob = new Blob([bundleHtml], { type: 'text/html;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    setSandboxBlobUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [bundleHtml, previewMode]);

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

  const openInNewTabHref =
    previewMode === 'cloud' && cloudSession?.previewUrl
      ? cloudSession.previewUrl
      : sandboxBlobUrl || undefined;

  return (
    <section
      aria-label="Live application preview"
      className="flex flex-col h-full bg-[#040714] min-h-0"
    >
      {/* Browser-Style Preview Chrome Toolbar */}
      <div className="px-3.5 py-2 border-b border-[#6EA8FF]/16 bg-[#070C20]/95 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {/* Window Chrome + Viewport Controls */}
        <div className="flex items-center gap-2.5">
          <div className="hidden sm:flex items-center gap-1.5 mr-1" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-[#8257FF]/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#C4B5FD]/75" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#42B9FF]/80" />
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#080817] border border-white/[0.08]">
            {(
              [
                { mode: 'desktop' as const, Icon: Monitor, label: 'Desktop preview' },
                { mode: 'tablet' as const, Icon: Tablet, label: 'Tablet preview' },
                { mode: 'mobile' as const, Icon: Smartphone, label: 'Mobile preview' },
              ]
            ).map(({ mode, Icon, label }) => {
              const active = viewport === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewport(mode)}
                  aria-label={label}
                  className={`relative p-1.5 rounded-md transition-colors ${
                    active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="pf-preview-viewport-pill"
                      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                      className="absolute inset-0 rounded-md bg-gradient-to-r from-[#8257FF]/30 to-[#42B9FF]/25 border border-[#8257FF]/45"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="w-3.5 h-3.5 relative z-10" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Browser Address Bar */}
        <div className="flex-1 min-w-[120px] max-w-md px-3 py-1 rounded-lg bg-[#080817] border border-white/[0.08] text-xs font-mono text-[#DDD6FE] truncate flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 truncate">
            {isBundling ? (
              <Loader2 className="w-3 h-3 text-[#42B9FF] animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  bundleError || runtimeError ? 'bg-[#C4B5FD]' : 'bg-[#42B9FF]'
                }`}
              />
            )}
            <span className="truncate">{activeUrl}</span>
          </span>
          {previewMode === 'sandbox' && entryPath && (
            <span className="text-[10px] text-[#B6A8D9] shrink-0 hidden sm:inline">
              {entryPath}
            </span>
          )}
        </div>

        {/* Preview Mode Toggle, Refresh & Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center p-0.5 rounded-lg bg-[#080817] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setPreviewMode('sandbox')}
              className={`relative px-2 py-1 text-[10px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                previewMode === 'sandbox' ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {previewMode === 'sandbox' && (
                <motion.span
                  layoutId="pf-preview-mode-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-md bg-[#8257FF]/28 border border-[#8257FF]/45"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">Sandbox</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('cloud')}
              className={`relative px-2 py-1 text-[10px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                previewMode === 'cloud' ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {previewMode === 'cloud' && (
                <motion.span
                  layoutId="pf-preview-mode-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-md bg-[#42B9FF]/22 border border-[#42B9FF]/45"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">Cloud URL</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setManualSeed((s) => s + 1)}
            aria-label="Refresh preview"
            title="Refresh preview"
            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBundling ? 'animate-spin text-[#42B9FF]' : ''}`} />
          </button>
          {openInNewTabHref && (
            <a
              href={openInNewTabHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open preview in new tab"
              title="Open preview in new tab"
              className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Preview Status Bar */}
      <div className="px-3.5 py-1.5 border-b border-[#6EA8FF]/12 bg-[#050919]/92 flex items-center justify-between gap-2 text-[11px] text-[#A9B5DC] shrink-0">
        {previewMode === 'cloud' ? (
          <span className="inline-flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>
              {cloudStatus === 'running' && cloudSession?.previewUrl
                ? `Cloud container active (${cloudSession.providerId.toUpperCase()})`
                : 'Cloud container preview requires an active cloud sandbox dev server'}
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>Isolated React sandbox (React + Tailwind CSS + Lucide)</span>
          </span>
        )}
        {isBundling && previewMode === 'sandbox' ? (
          <span className="inline-flex items-center gap-1.5 text-[#42B9FF] font-medium">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            <span>Bundling...</span>
          </span>
        ) : (
          <span className="text-[10px] font-mono text-[#42B9FF] uppercase">
            {bundleError || runtimeError ? 'Error' : 'Live'}
          </span>
        )}
      </div>

      {/* Runtime / Bundle Error Banner */}
      {previewMode === 'sandbox' && (bundleError || runtimeError) && (
        <div className="m-3 p-3.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] space-y-1.5 shrink-0">
          <div className="flex items-center gap-2 font-medium text-[#C4B5FD]">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{bundleError ? 'Preview Build Error' : 'Preview Runtime Error'}</span>
          </div>
          <pre className="font-mono text-[11px] whitespace-pre-wrap text-[#DDD6FE] max-h-36 overflow-y-auto">
            {bundleError || runtimeError}
          </pre>
        </div>
      )}

      {/* Viewport Canvas */}
      <div className="flex-1 overflow-auto p-3 md:p-4 flex justify-center items-stretch bg-[#040714] min-h-0">
        <div
          className={`${frameWidthClass} h-full min-h-[380px] rounded-2xl bg-[#040714] border border-[#6EA8FF]/28 overflow-hidden shadow-[0_18px_48px_-14px_rgba(2,5,18,0.92),0_0_28px_-14px_rgba(66,185,255,0.28)] transition-all duration-200 flex flex-col`}
        >
          {previewMode === 'cloud' ? (
            cloudStatus === 'running' && cloudSession?.previewUrl ? (
              <iframe
                key={`${cloudSession.previewUrl}_${manualSeed}`}
                title={`Cloud Preview for ${project.name}`}
                src={cloudSession.previewUrl}
                sandbox="allow-scripts allow-forms allow-popups"
                className="w-full h-full flex-1 border-0 bg-[#080817]"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <Cloud className="w-8 h-8 text-[#8257FF]/80" aria-hidden="true" />
                <div className="space-y-1.5 max-w-sm">
                  <p className="text-sm font-medium text-white">
                    {cloudConfigured
                      ? 'Cloud Container Preview Not Running'
                      : 'Cloud Execution Not Configured (Optional)'}
                  </p>
                  <p className="text-xs text-[#B6A8D9] leading-relaxed">
                    {cloudConfigured
                      ? `Start an isolated cloud container in the runtime bar above and run the dev server to preview ${project.framework} projects on a live container URL.`
                      : 'E2B and Daytona are optional cloud container providers and can be configured later. Use React Sandbox to preview UI components independently.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewMode('sandbox')}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#211638] border border-[#8257FF]/35 hover:border-[#42B9FF]/50 rounded-lg transition-colors"
                >
                  Switch to React Sandbox
                </button>
              </div>
            )
          ) : isBundling && !bundleHtml ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-xs text-[#DDD6FE] p-8">
              <Loader2 className="w-5 h-5 text-[#8257FF] animate-spin" aria-hidden="true" />
              <span>Bundling workspace React components...</span>
            </div>
          ) : bundleHtml ? (
            <iframe
              ref={iframeRef}
              key={`${project.id}_${manualSeed}_${bundleHtml.length}`}
              title={`Preview for ${project.name}`}
              sandbox="allow-scripts"
              srcDoc={bundleHtml}
              className="w-full h-full flex-1 border-0 bg-[#080817]"
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[#B6A8D9]">
              Fix the preview build error above or click Refresh to re-bundle supported React files.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
