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

function mapCloudStatusLabel(status: CloudWorkspaceStatus): string {
  if (status === 'starting') return 'Building';
  if (status === 'installing') return 'Building';
  if (status === 'running') return 'Live';
  if (status === 'error') return 'Failed';
  return 'Draft';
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
    <div className="bg-[#0B0B0E] border-b border-zinc-800/80 shrink-0">
      <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Cloud Provider & Status */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 text-xs text-zinc-300">
            <Box className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
            <span className="font-medium">Cloud Execution</span>
          </div>

          <select
            aria-label="Cloud execution provider"
            value={selectedProvider}
            disabled={isRunning || isBusy}
            onChange={(e) => onSelectProvider(e.target.value as CloudProviderId)}
            className="bg-[#111114] border border-zinc-800 text-zinc-200 text-xs rounded-md px-2.5 py-1 focus:outline-none focus:border-violet-500 disabled:opacity-50"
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

          <span className="text-[11px] text-zinc-500 font-mono">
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
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white rounded-md bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-40 disabled:pointer-events-none transition-all whitespace-nowrap"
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-zinc-700 rounded-md transition-colors whitespace-nowrap"
              >
                <PackageCheck className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                <span>npm install</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onStartDevServer}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-zinc-700 rounded-md transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                <span>Run Dev Server</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onRestartWorkspace}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-300 bg-[#111114] border border-zinc-800 hover:border-zinc-700 rounded-md transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Restart</span>
              </button>

              <button
                type="button"
                onClick={onStopWorkspace}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 rounded-md transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTerminal}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              terminalOpen
                ? 'text-violet-200 bg-violet-500/15 border-violet-500/40'
                : 'text-zinc-300 bg-[#111114] border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <TerminalSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Terminal</span>
          </button>
        </div>
      </div>

      {/* Clear Configuration Status / Error Banner */}
      {errorMessage ? (
        <div className="px-4 py-1.5 border-t border-zinc-800/70 bg-[#111114] flex items-center gap-2 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span className="text-rose-200">{errorMessage}</span>
        </div>
      ) : !isProviderConfigured ? (
        <div className="px-4 py-1.5 border-t border-zinc-800/70 bg-[#0D0D10] flex items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 text-blue-400" aria-hidden="true" />
            <span>
              Cloud Execution is optional and not configured yet ({activeProvider?.name}:{' '}
              <span className="font-mono text-zinc-300">{activeProvider?.envVarName}</span>).
              AI Builder, Code Editor, and React Sandbox run independently.
            </span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
