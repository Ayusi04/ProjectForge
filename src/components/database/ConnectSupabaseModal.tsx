import { useState } from 'react';
import { CheckCircle2, Database, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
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
      purpose: 'Supabase project API base URL (server-side)',
    },
    {
      key: 'SUPABASE_ANON_KEY',
      configured: status.anonKeyConfigured,
      purpose: 'Public anon key for client REST & RLS examples',
    },
    {
      key: 'SUPABASE_SERVICE_ROLE_KEY',
      configured: status.serviceRoleConfigured,
      purpose: 'Server-only admin key for Auth & Storage proxy routes',
    },
    {
      key: 'SUPABASE_DB_URL',
      configured: status.dbUrlConfigured,
      purpose: 'Direct PostgreSQL connection URI for live SQL, DDL & migrations',
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Backend Provider & Supabase Connection"
      subtitle={`Active scope: ${activeScopeLabel} · Credentials are optional during development and remain server-side.`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {/* Modular Provider Selector */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-300">Database Backend Providers</div>
          <div className="grid grid-cols-1 gap-2">
            {providers.map((p) => (
              <div
                key={p.id}
                className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                  p.id === 'supabase'
                    ? 'bg-[#09090B] border-violet-500/40'
                    : 'bg-[#09090B]/60 border-zinc-800/80 opacity-70'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                    <Database className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                    <span>{p.name}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{p.description}</p>
                </div>
                <span
                  className={`text-[11px] font-medium shrink-0 ${
                    p.configured
                      ? 'text-emerald-400'
                      : p.available
                        ? 'text-zinc-400'
                        : 'text-zinc-500'
                  }`}
                >
                  {p.configured ? 'Connected' : p.available ? 'Optional · Not connected' : 'Adapter slot'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Server Environment Secret Checklist */}
        <div className="rounded-lg bg-[#09090B] border border-zinc-800/80 divide-y divide-zinc-800/70">
          <div className="px-4 py-2.5 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-200 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Server Environment Secrets (Settings &gt; Secrets)</span>
            </span>
            {status.projectRef && (
              <span className="font-mono text-[11px] text-zinc-400">ref: {status.projectRef}</span>
            )}
          </div>
          {envRows.map((row) => (
            <div key={row.key} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-mono text-zinc-200">{row.key}</div>
                <div className="text-[11px] text-zinc-500">{row.purpose}</div>
              </div>
              {row.configured ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Configured</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-zinc-400 shrink-0">
                  <XCircle className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                  <span>Not set</span>
                </span>
              )}
            </div>
          ))}
        </div>

        {status.error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
            {status.error}
          </div>
        )}

        <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[11px] text-blue-200/90 leading-relaxed">
          Service-role and database connection credentials are read exclusively on the server via{' '}
          <span className="font-mono">process.env</span> and are never exposed to browser code.
          Add the secrets above in <span className="font-medium">Settings &gt; Secrets</span>, then
          click Verify Connection.
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-zinc-400 font-mono">
            {status.connected
              ? `Status: Connected${status.latencyMs !== null ? ` (${status.latencyMs} ms)` : ''}`
              : 'Status: Disconnected (Draft Mode)'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-zinc-300 rounded-lg border border-zinc-800 hover:bg-zinc-900"
            >
              Close
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-50"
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
