import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { DatabaseProviderOption } from '../../services/supabaseService';
import type { SupabaseConnectionStatus } from '../../types';
import { Modal } from '../ui/Modal';

interface ConnectSupabaseModalProps {
  open: boolean;
  onClose: () => void;
  status: SupabaseConnectionStatus;
  providers: DatabaseProviderOption[];
  activeScopeLabel: string;
  onVerifyConnection: () => Promise<void>;
}

export function ConnectSupabaseModal({
  open,
  onClose,
  status,
  providers,
  activeScopeLabel,
  onVerifyConnection,
}: ConnectSupabaseModalProps) {
  const [testing, setTesting] = useState(false);

  const handleTest = async () => {
    setTesting(true);
    try {
      await onVerifyConnection();
    } finally {
      setTesting(false);
    }
  };

  const envRows = [
    {
      key: 'SUPABASE_URL',
      configured: status.urlConfigured,
      purpose: 'Project API URL (Supabase Dashboard > Project Settings > API)',
    },
    {
      key: 'SUPABASE_ANON_KEY',
      configured: status.anonKeyConfigured,
      purpose: 'Public anon key for generated REST & client SDK examples',
    },
    {
      key: 'SUPABASE_SERVICE_ROLE_KEY',
      configured: status.serviceRoleConfigured,
      purpose: 'Server-only admin key for live Auth Admin & Storage proxy routes',
    },
    {
      key: 'SUPABASE_DB_URL',
      configured: status.dbUrlConfigured,
      purpose: 'Direct Postgres connection URI (Settings > Database > Connection string)',
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Supabase Configuration & Status"
      subtitle={`Scope: ${activeScopeLabel} · Optional during development; configure credentials anytime.`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Live Detection Summary */}
        <div className="p-3.5 rounded-xl bg-[#080817] border border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Database className="w-4 h-4 text-[#8257FF] shrink-0" aria-hidden="true" />
            <div>
              <div className="font-medium text-white">
                Supabase Connection:{' '}
                <span className={status.connected ? 'text-[#42B9FF]' : 'text-[#C4B5FD]'}>
                  {status.connected ? 'Connected' : 'Not Configured'}
                </span>
              </div>
              <div className="text-[11px] text-[#B6A8D9] mt-0.5">
                {status.connected
                  ? `Detected server credentials${status.projectRef ? ` (ref: ${status.projectRef})` : ''}`
                  : 'All other ProjectForge features, AI Builder, and Draft schemas continue working.'}
              </div>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 ${
              status.connected
                ? 'bg-[#42B9FF]/15 text-[#42B9FF] border border-[#42B9FF]/35'
                : 'bg-[#211638] text-[#DDD6FE] border border-white/10'
            }`}
          >
            {status.connected ? 'Connected' : 'Not Configured'}
          </span>
        </div>

        {/* Modular Provider Selector */}
        {providers.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#DDD6FE]">Database Provider Adapters</div>
            <div className="grid grid-cols-1 gap-2">
              {providers.map((p) => (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                    p.id === 'supabase'
                      ? 'bg-[#080817] border-[#8257FF]/45'
                      : 'bg-[#080817]/60 border-white/10 opacity-70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">{p.name}</div>
                    <p className="text-[11px] text-[#B6A8D9] mt-0.5">{p.description}</p>
                  </div>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      p.configured ? 'text-[#42B9FF]' : 'text-[#B6A8D9]'
                    }`}
                  >
                    {p.configured ? 'Connected' : p.available ? 'Not Configured' : 'Adapter slot'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Server Environment Secret Checklist */}
        <div className="rounded-xl bg-[#080817] border border-white/10 divide-y divide-white/10">
          <div className="px-4 py-2.5 flex items-center justify-between text-xs">
            <span className="font-medium text-[#DDD6FE] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>Detected Server Environment Secrets</span>
            </span>
            {status.projectRef && (
              <span className="font-mono text-[11px] text-[#B6A8D9]">ref: {status.projectRef}</span>
            )}
          </div>
          {envRows.map((row) => (
            <div key={row.key} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-mono text-[#DDD6FE]">{row.key}</div>
                <div className="text-[11px] text-[#B6A8D9]/75">{row.purpose}</div>
              </div>
              {row.configured ? (
                <span className="inline-flex items-center gap-1 text-[#42B9FF] shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Connected</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#B6A8D9] shrink-0">
                  <XCircle className="w-3.5 h-3.5 text-[#B6A8D9]/60" aria-hidden="true" />
                  <span>Not Configured</span>
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Step-by-Step Setup Instructions */}
        <div className="p-3.5 rounded-xl bg-[#42B9FF]/10 border border-[#42B9FF]/25 text-[11px] text-[#DDD6FE] space-y-1.5 leading-relaxed">
          <div className="font-medium text-[#42B9FF]">How to configure Supabase later</div>
          <ol className="list-decimal list-inside space-y-1 text-[#DDD6FE]/90">
            <li>
              In your Supabase project, copy <span className="font-mono">Project URL</span>,{' '}
              <span className="font-mono">anon</span> key, <span className="font-mono">service_role</span>{' '}
              key, and Postgres <span className="font-mono">Connection string</span>.
            </li>
            <li>
              Add <span className="font-mono">SUPABASE_URL</span>,{' '}
              <span className="font-mono">SUPABASE_ANON_KEY</span>,{' '}
              <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span>, and{' '}
              <span className="font-mono">SUPABASE_DB_URL</span> in{' '}
              <span className="font-medium">Settings &gt; Secrets</span> (never stored in browser code).
            </li>
            <li>
              Click <span className="font-medium">Verify Connection</span> below to detect your
              credentials and unlock live SQL, Auth Admin, Storage, and Migrations.
            </li>
          </ol>
        </div>

        {status.error && (
          <div className="p-3 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE]">
            {status.error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-[#B6A8D9] font-mono">
            {status.connected
              ? `Status: Connected${status.latencyMs !== null ? ` (${status.latencyMs} ms)` : ''}`
              : 'Status: Not Configured'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{testing ? 'Verifying...' : 'Verify Connection'}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
