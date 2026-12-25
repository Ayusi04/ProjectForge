import {
  AlertTriangle,
  Box,
  Info,
  PackageCheck,
  Play,
  RotateCcw,
  Square,
  TerminalSquare,
} from 'lucide-react';
import type {
  CloudProviderId,
  CloudProviderInfo,
  CloudWorkspaceSession,
  CloudWorkspaceStatus,
} from '../../types';
import { StatusBadge } from '../ui/StatusBadge';

interface CloudRuntimeBarProps {
  providers: CloudProviderInfo[];
  selectedProvider: CloudProviderId;
  session: CloudWorkspaceSession | null;
  status: CloudWorkspaceStatus;
  errorMessage: string | null;
  terminalOpen: boolean;
  onSelectProvider: (id: CloudProviderId) => void;
  onStartWorkspace: () => void;
  onStopWorkspace: () => void;
  onRestartWorkspace: () => void;
  onInstallDeps: () => void;
  onStartDevServer: () => void;
  onToggleTerminal: () => void;
}

export function CloudRuntimeBar({
  providers,
  selectedProvider,
  session,
  status,
  errorMessage,
  terminalOpen,
  onSelectProvider,
  onStartWorkspace,
  onStopWorkspace,
  onRestartWorkspace,
  onInstallDeps,
  onStartDevServer,
  onToggleTerminal,
}: CloudRuntimeBarProps) {
  const activeProvider = providers.find((p) => p.id === selectedProvider) ?? providers[0];
  const anyConfigured = providers.some((p) => p.configured);
  const isProviderConfigured = Boolean(activeProvider?.configured);
  const isBusy = status === 'starting' || status === 'installing';
  const isRunning = status === 'running';

  return (
    <div className="bg-[#060B1F]/95 border-b border-[#6EA8FF]/14 shrink-0">
      <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Cloud Provider & Status */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 text-xs text-[#DDD6FE]">
            <Box className="w-3.5 h-3.5 text-[#8257FF] shrink-0" aria-hidden="true" />
            <span className="font-medium">Cloud Execution</span>
          </div>

          <select
            aria-label="Cloud execution provider"
            value={selectedProvider}
            disabled={isRunning || isBusy}
            onChange={(e) => onSelectProvider(e.target.value as CloudProviderId)}
            className="bg-[#211638] border border-white/[0.1] text-[#DDD6FE] text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#8257FF] disabled:opacity-50"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.configured ? '(Configured)' : '(Optional · Not configured)'}
              </option>
            ))}
          </select>

          <StatusBadge
            status={
              status === 'starting'
                ? 'Building'
                : status === 'installing'
                  ? 'Building'
                  : status === 'running'
                    ? 'Live'
                    : status === 'error'
                      ? 'Failed'
                      : 'Draft'
            }
          />

          <span className="text-[11px] text-[#B6A8D9] font-mono">
            {status === 'starting'
              ? 'Provisioning isolated container...'
              : status === 'installing'
                ? 'Installing npm dependencies...'
                : status === 'running' && session
                  ? `Sandbox ${session.sandboxId.slice(0, 10)}`
                  : status === 'error'
                    ? 'Container error'
                    : isProviderConfigured
                      ? 'Ready to start'
                      : anyConfigured
                        ? 'Select configured provider'
                        : 'Optional · Not configured'}
          </span>
        </div>

        {/* Right: Container Lifecycle Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {!isRunning ? (
            <button
              type="button"
              disabled={isBusy || !isProviderConfigured}
              title={
                isProviderConfigured
                  ? 'Start isolated cloud container'
                  : `Optional: configure ${activeProvider?.envVarName ?? 'cloud provider key'} later to start cloud containers`
              }
              onClick={onStartWorkspace}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white rounded-lg disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>
                {isBusy
                  ? 'Starting...'
                  : isProviderConfigured
                    ? 'Start Container'
                    : 'Container Not Configured'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={onInstallDeps}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#DDD6FE] bg-[#211638] border border-white/[0.1] hover:border-[#42B9FF]/40 rounded-lg transition-colors whitespace-nowrap"
              >
                <PackageCheck className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                <span>npm install</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onStartDevServer}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#DDD6FE] bg-[#211638] border border-white/[0.1] hover:border-[#42B9FF]/40 rounded-lg transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
                <span>Run Dev Server</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onRestartWorkspace}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#DDD6FE] bg-[#211638] border border-white/[0.1] hover:border-white/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Restart</span>
              </button>

              <button
                type="button"
                onClick={onStopWorkspace}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#DDD6FE] bg-[#8257FF]/15 border border-[#C4B5FD]/35 hover:bg-[#8257FF]/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current text-[#C4B5FD]" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTerminal}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              terminalOpen
                ? 'text-white bg-[#8257FF]/20 border-[#8257FF]/45'
                : 'text-[#DDD6FE] bg-[#211638] border-white/[0.1] hover:border-[#42B9FF]/40'
            }`}
          >
            <TerminalSquare className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>Terminal</span>
          </button>
        </div>
      </div>

      {/* Clear Configuration Status / Error Banner */}
      {errorMessage ? (
        <div className="px-4 py-1.5 border-t border-white/[0.06] bg-[#17102B]/85 flex items-center gap-2 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#C4B5FD]" aria-hidden="true" />
          <span className="text-[#DDD6FE]">{errorMessage}</span>
        </div>
      ) : !isProviderConfigured ? (
        <div className="px-4 py-1.5 border-t border-white/[0.06] bg-[#17102B]/60 flex items-center justify-between gap-2 text-[11px] text-[#B6A8D9]">
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 text-[#42B9FF]" aria-hidden="true" />
            <span>
              Cloud Execution is optional and not configured yet ({activeProvider?.name}:{' '}
              <span className="font-mono text-[#DDD6FE]">{activeProvider?.envVarName}</span>).
              AI Builder, Code Editor, and React Sandbox run independently.
            </span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
