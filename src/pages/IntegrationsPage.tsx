import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  FolderGit2,
  Github,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { GitHubConnectModal } from '../components/github/GitHubConnectModal';
import {
  disconnectGitHubAccount,
  fetchGitHubAuthStatus,
} from '../services/githubService';
import {
  fetchIntegrationsOverview,
  type IntegrationsOverviewStatus,
} from '../services/integrationsService';
import { testSupabaseConnection } from '../services/supabaseService';
import type { AppRoute, GitHubAuthStatus } from '../types';

interface IntegrationsPageProps {
  onNavigate: (route: AppRoute) => void;
  onSetGithubConnected: (connected: boolean) => void;
}

export function IntegrationsPage({
  onNavigate,
  onSetGithubConnected,
}: IntegrationsPageProps) {
  const [overview, setOverview] = useState<IntegrationsOverviewStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [supabaseNotice, setSupabaseNotice] = useState<string | null>(null);
  const [githubConnectOpen, setGithubConnectOpen] = useState(false);
  const [disconnectingGitHub, setDisconnectingGitHub] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const res = await fetchIntegrationsOverview();
    setLoading(false);
    if (!res.ok || !res.data) {
      setLoadError(res.error || 'Failed to inspect server integration statuses.');
      return;
    }
    setOverview(res.data);
    onSetGithubConnected(res.data.github.connected);
  }, [onSetGithubConnected]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleVerifySupabase = async () => {
    setTestingSupabase(true);
    setSupabaseNotice(null);
    try {
      const res = await testSupabaseConnection();
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              supabase: {
                ...res.status,
                providers: res.providers,
              },
            }
          : prev
      );
      if (res.status.connected) {
        setSupabaseNotice(
          `Verified live Supabase connection${
            res.status.latencyMs !== null ? ` (${res.status.latencyMs} ms)` : ''
          }.`
        );
      } else {
        setSupabaseNotice(
          res.status.error ||
            'Supabase is not configured. Add the required server secrets and retry.'
        );
      }
    } finally {
      setTestingSupabase(false);
    }
  };

  const handleDisconnectGitHub = async () => {
    setDisconnectingGitHub(true);
    try {
      await disconnectGitHubAccount();
      const nextGh = await fetchGitHubAuthStatus();
      setOverview((prev) => (prev ? { ...prev, github: nextGh } : prev));
      onSetGithubConnected(nextGh.connected);
    } finally {
      setDisconnectingGitHub(false);
    }
  };

  const handleCopyCallback = (url: string) => {
    navigator.clipboard?.writeText(url);
    setCopiedCallback(true);
    window.setTimeout(() => setCopiedCallback(false), 1800);
  };

  const supabase = overview?.supabase;
  const github = overview?.github;
  const callbackUrl = github?.callbackUrl || `${window.location.origin}/auth/callback`;

  const supabaseAnyConfigured = Boolean(
    supabase?.urlConfigured ||
      supabase?.anonKeyConfigured ||
      supabase?.serviceRoleConfigured ||
      supabase?.dbUrlConfigured
  );
  const supabaseStatusLabel = supabase?.connected
    ? 'Connected'
    : supabaseAnyConfigured
      ? 'Partially Configured'
      : 'Not Configured';

  const githubStatusLabel = github?.connected
    ? 'Connected'
    : github?.configured
      ? 'Configured · Not Authorized'
      : 'Not Configured';

  const supabaseSecretChecks = [
    {
      name: 'SUPABASE_URL',
      configured: Boolean(supabase?.urlConfigured),
      hint: 'Project API URL from Supabase Dashboard > Project Settings > API',
      serverOnly: false,
    },
    {
      name: 'SUPABASE_ANON_KEY',
      configured: Boolean(supabase?.anonKeyConfigured),
      hint: 'Public anon key used for generated client REST examples',
      serverOnly: false,
    },
    {
      name: 'SUPABASE_SERVICE_ROLE_KEY',
      configured: Boolean(supabase?.serviceRoleConfigured),
      hint: 'Server-only admin secret for Auth Admin and Storage proxy routes',
      serverOnly: true,
    },
    {
      name: 'SUPABASE_DB_URL',
      configured: Boolean(supabase?.dbUrlConfigured),
      hint: 'Server-only PostgreSQL connection URI for live SQL, tables, and migrations',
      serverOnly: true,
    },
  ];

  const githubSecretChecks = [
    {
      name: 'GITHUB_CLIENT_ID',
      configured: Boolean(github?.clientIdConfigured),
      hint: 'OAuth App Client ID from GitHub Developer Settings',
      serverOnly: false,
    },
    {
      name: 'GITHUB_CLIENT_SECRET',
      configured: Boolean(github?.clientSecretConfigured),
      hint: 'Server-only OAuth App Client Secret for secure token exchange',
      serverOnly: true,
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="max-w-6xl mx-auto space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Integrations Configuration
          </h1>
          <p className="text-sm text-[#B6A8D9] mt-1">
            Connect optional Supabase and GitHub infrastructure anytime. Application generation,
            editing, and preview always run independently without them.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 rounded-xl bg-[#211638] border border-white/10 hover:border-[#8257FF]/45 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#42B9FF] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh Server Status</span>
        </button>
      </div>

      {/* Security & Non-Blocking Guarantee Notice */}
      <div className="p-4 rounded-2xl card-glass-purple flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-[#42B9FF] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs text-slate-300 space-y-1 leading-relaxed">
          <div className="font-medium text-white">
            Optional During Development · Server-Side Secret Isolation
          </div>
          <p className="text-[#B6A8D9]">
            Missing Supabase or GitHub credentials never block startup or AI code generation. All
            privileged credentials (<span className="font-mono text-slate-200">SUPABASE_SERVICE_ROLE_KEY</span>,{' '}
            <span className="font-mono text-slate-200">SUPABASE_DB_URL</span>, and{' '}
            <span className="font-mono text-slate-200">GITHUB_CLIENT_SECRET</span>) are read
            exclusively on the Node.js server from environment secrets—never stored in or sent to
            browser code. Connection checks below verify live server reachability and never simulate
            success.
          </p>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-[#211638] border border-[#C4B5FD]/40 text-xs text-[#DDD6FE] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Primary Integrations Grid: Supabase + GitHub */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* SUPABASE CARD */}
        <section
          aria-label="Supabase integration configuration"
          className="rounded-2xl card-glass-purple flex flex-col overflow-hidden"
        >
          <div className="p-5 border-b border-white/10 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#42B9FF]/15 border border-[#42B9FF]/35 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Supabase Database &amp; Auth
                </h2>
                <p className="text-xs text-[#B6A8D9] mt-0.5">
                  Optional live PostgreSQL, Visual Table Editor, SQL Editor, Auth Admin, and Storage
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 border ${
                supabase?.connected
                  ? 'bg-[#42B9FF]/15 text-[#42B9FF] border-[#42B9FF]/30'
                  : supabaseAnyConfigured
                    ? 'bg-[#8257FF]/15 text-[#C4B5FD] border-[#8257FF]/35'
                    : 'bg-[#080817] text-[#B6A8D9] border-white/10'
              }`}
            >
              {supabaseStatusLabel}
            </span>
          </div>

          <div className="p-5 space-y-4 flex-1">
            {/* Live metrics when connected */}
            {supabase?.connected && (
              <div className="p-3 rounded-xl bg-[#080817]/85 border border-[#42B9FF]/30 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-[11px] text-[#B6A8D9]">Project Ref</div>
                  <div className="font-mono text-slate-100 truncate">
                    {supabase.projectRef || 'Configured'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#B6A8D9]">SQL Engine</div>
                  <div className="font-mono text-slate-100">
                    {supabase.sqlConnected ? 'Connected' : 'REST only'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#B6A8D9]">DB Size</div>
                  <div className="font-mono text-slate-100 truncate">
                    {supabase.databaseSizeLabel}
                  </div>
                </div>
              </div>
            )}

            {/* Server Env Checklist */}
            <div className="rounded-xl bg-[#080817]/85 border border-white/10 divide-y divide-white/[0.06]">
              {supabaseSecretChecks.map((item) => (
                <div
                  key={item.name}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-200">{item.name}</span>
                      {item.serverOnly && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#211638] border border-white/10 text-[#B6A8D9]">
                          Server-only
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#B6A8D9]/80 mt-0.5">{item.hint}</p>
                  </div>
                  {item.configured ? (
                    <span className="inline-flex items-center gap-1 text-[#42B9FF] shrink-0 text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Set</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#B6A8D9] shrink-0 text-[11px]">
                      <XCircle className="w-3.5 h-3.5 text-[#B6A8D9]/70" aria-hidden="true" />
                      <span>Missing</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Setup Instructions */}
            <div className="p-3.5 rounded-xl bg-[#42B9FF]/10 border border-[#42B9FF]/25 text-[11px] text-sky-100/90 space-y-1.5 leading-relaxed">
              <div className="font-medium text-[#42B9FF]">Administrator Setup Instructions</div>
              <ol className="list-decimal list-inside space-y-1 text-sky-100/85">
                <li>
                  Open your project in the{' '}
                  <a
                    href="https://supabase.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-white inline-flex items-center gap-0.5"
                  >
                    Supabase Dashboard
                    <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                  </a>{' '}
                  and copy <span className="font-mono">Project URL</span>,{' '}
                  <span className="font-mono">anon</span> key,{' '}
                  <span className="font-mono">service_role</span> key, and Postgres{' '}
                  <span className="font-mono">Connection string</span>.
                </li>
                <li>
                  Add <span className="font-mono">SUPABASE_URL</span>,{' '}
                  <span className="font-mono">SUPABASE_ANON_KEY</span>,{' '}
                  <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span>, and{' '}
                  <span className="font-mono">SUPABASE_DB_URL</span> in{' '}
                  <span className="font-medium">Settings &gt; Secrets</span> (or server{' '}
                  <span className="font-mono">.env</span>).
                </li>
                <li>
                  Click <span className="font-medium">Verify Supabase Connection</span> below to
                  probe live connectivity before using live Database Studio features.
                </li>
              </ol>
            </div>

            {(supabaseNotice || supabase?.error) && (
              <div
                className={`p-3 rounded-xl border text-xs ${
                  supabase?.connected
                    ? 'bg-[#42B9FF]/10 border-[#42B9FF]/30 text-sky-100'
                    : 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#DDD6FE]'
                }`}
              >
                {supabase?.error || supabaseNotice}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-white/10 bg-[#080817]/70 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleVerifySupabase()}
              disabled={testingSupabase}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-xl disabled:opacity-50"
            >
              {testingSupabase ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{testingSupabase ? 'Verifying...' : 'Verify Supabase Connection'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ name: 'database' })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
            >
              <span>Database Studio</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* GITHUB CARD */}
        <section
          aria-label="GitHub integration configuration"
          className="rounded-2xl card-glass-purple flex flex-col overflow-hidden"
        >
          <div className="p-5 border-b border-white/10 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#8257FF]/15 border border-[#8257FF]/35 flex items-center justify-center shrink-0">
                <FolderGit2 className="w-4 h-4 text-[#8257FF]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  GitHub OAuth &amp; Repository Sync
                </h2>
                <p className="text-xs text-[#B6A8D9] mt-0.5">
                  Optional OAuth sign-in, repository import, branch operations, pull/push, and AI commits
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 border ${
                github?.connected
                  ? 'bg-[#42B9FF]/15 text-[#42B9FF] border-[#42B9FF]/30'
                  : github?.configured
                    ? 'bg-[#8257FF]/15 text-[#C4B5FD] border-[#8257FF]/35'
                    : 'bg-[#080817] text-[#B6A8D9] border-white/10'
              }`}
            >
              {githubStatusLabel}
            </span>
          </div>

          <div className="p-5 space-y-4 flex-1">
            {/* Authenticated GitHub Account Card */}
            {github?.connected && github.user && (
              <div className="p-3 rounded-xl bg-[#080817]/85 border border-[#42B9FF]/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {github.user.avatarUrl && (
                    <img
                      src={github.user.avatarUrl}
                      alt={github.user.login}
                      className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0"
                    />
                  )}
                  <div className="min-w-0 text-xs">
                    <div className="font-medium text-white truncate">
                      {github.user.name || github.user.login}{' '}
                      <span className="font-mono text-[#B6A8D9]">@{github.user.login}</span>
                    </div>
                    <div className="text-[11px] text-[#42B9FF]">
                      Authorized via server-side HttpOnly OAuth session
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={disconnectingGitHub}
                  onClick={() => void handleDisconnectGitHub()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-200 hover:text-white rounded-lg border border-white/10 hover:bg-white/5 shrink-0"
                >
                  <LogOut className="w-3 h-3" aria-hidden="true" />
                  <span>{disconnectingGitHub ? 'Disconnecting...' : 'Disconnect'}</span>
                </button>
              </div>
            )}

            {/* Server Env Checklist */}
            <div className="rounded-xl bg-[#080817]/85 border border-white/10 divide-y divide-white/[0.06]">
              {githubSecretChecks.map((item) => (
                <div
                  key={item.name}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-200">{item.name}</span>
                      {item.serverOnly && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#211638] border border-white/10 text-[#B6A8D9]">
                          Server-only
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#B6A8D9]/80 mt-0.5">{item.hint}</p>
                  </div>
                  {item.configured ? (
                    <span className="inline-flex items-center gap-1 text-[#42B9FF] shrink-0 text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Set</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#B6A8D9] shrink-0 text-[11px]">
                      <XCircle className="w-3.5 h-3.5 text-[#B6A8D9]/70" aria-hidden="true" />
                      <span>Missing</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Setup Instructions + Callback URL */}
            <div className="p-3.5 rounded-xl bg-[#42B9FF]/10 border border-[#42B9FF]/25 text-[11px] text-sky-100/90 space-y-2 leading-relaxed">
              <div className="font-medium text-[#42B9FF]">Administrator Setup Instructions</div>
              <ol className="list-decimal list-inside space-y-1 text-sky-100/85">
                <li>
                  Create an OAuth App in{' '}
                  <a
                    href="https://github.com/settings/developers"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-white inline-flex items-center gap-0.5"
                  >
                    GitHub Developer Settings
                    <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                  </a>
                  .
                </li>
                <li>
                  Set the <span className="font-medium">Authorization callback URL</span> to:
                  <div className="mt-1 flex items-center gap-1.5">
                    <code className="flex-1 px-2 py-1 rounded-lg bg-[#080817] border border-[#42B9FF]/30 font-mono text-[10px] text-sky-200 truncate select-all">
                      {callbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyCallback(callbackUrl)}
                      aria-label="Copy callback URL"
                      className="p-1.5 rounded-lg bg-[#080817] border border-[#42B9FF]/30 text-sky-200 hover:text-white shrink-0"
                    >
                      {copiedCallback ? (
                        <Check className="w-3 h-3 text-[#42B9FF]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </li>
                <li>
                  Add <span className="font-mono">GITHUB_CLIENT_ID</span> and{' '}
                  <span className="font-mono">GITHUB_CLIENT_SECRET</span> in{' '}
                  <span className="font-medium">Settings &gt; Secrets</span>, then click{' '}
                  <span className="font-medium">Connect GitHub Account</span> below.
                </li>
              </ol>
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-white/10 bg-[#080817]/70 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setGithubConnectOpen(true)}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-xl"
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {github?.connected ? 'Reconnect GitHub Account' : 'Connect GitHub Account'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ name: 'github' })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
            >
              <span>GitHub Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      {/* Optional AI & Cloud Execution Providers Overview */}
      {overview && (
        <section
          aria-label="Optional AI and cloud runtime status"
          className="p-5 rounded-2xl card-glass-purple space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                AI Model &amp; Cloud Sandbox Providers
              </h2>
              <p className="text-xs text-[#B6A8D9] mt-0.5">
                Gemini powers app generation by default; OpenAI, Anthropic, E2B, and Daytona are
                optional add-ons.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'settings' })}
              className="text-xs text-[#42B9FF] hover:text-sky-300 font-medium"
            >
              Workspace Settings
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {[
              {
                label: 'Google Gemini',
                role: 'Default AI',
                configured: overview.aiProviders.some((p) => p.provider === 'gemini' && p.configured),
                env: 'GEMINI_API_KEY',
              },
              {
                label: 'OpenAI',
                role: 'Optional AI',
                configured: overview.aiProviders.some((p) => p.provider === 'openai' && p.configured),
                env: 'OPENAI_API_KEY',
              },
              {
                label: 'Anthropic',
                role: 'Optional AI',
                configured: overview.aiProviders.some(
                  (p) => p.provider === 'anthropic' && p.configured
                ),
                env: 'ANTHROPIC_API_KEY',
              },
              ...overview.cloudProviders.map((cp) => ({
                label: cp.name,
                role: 'Optional Sandbox',
                configured: cp.configured,
                env: cp.envVarName,
              })),
            ].map((item) => (
              <div
                key={item.label}
                className="p-3.5 rounded-xl bg-[#080817]/90 border border-white/[0.08] hover:border-[#8257FF]/35 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-200 truncate">{item.label}</span>
                  <span
                    className={`text-[10px] font-medium ${
                      item.configured ? 'text-[#42B9FF]' : 'text-[#B6A8D9]'
                    }`}
                  >
                    {item.configured ? 'Connected' : 'Not Configured'}
                  </span>
                </div>
                <div className="text-[11px] text-[#B6A8D9]/80">{item.role}</div>
                <div className="font-mono text-[10px] text-[#B6A8D9]/70 truncate">{item.env}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Optional Payment Providers (Stripe & Razorpay) */}
      {overview?.paymentProviders && (
        <section
          aria-label="Optional payment gateway status"
          className="p-5 rounded-2xl card-glass-purple space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                Billing &amp; Payment Gateways (Stripe &amp; Razorpay)
              </h2>
              <p className="text-xs text-[#B6A8D9] mt-0.5">
                Optional during development. Add Stripe or Razorpay server secrets to process
                verified subscription upgrades, webhooks, and refunds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'pricing' })}
              className="text-xs text-[#42B9FF] hover:text-sky-300 font-medium"
            >
              Pricing &amp; Plans
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {overview.paymentProviders.map((prov) => (
              <div
                key={prov.id}
                className="p-4 rounded-xl bg-[#080817]/85 border border-white/10 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-white">{prov.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-medium border ${
                      prov.configured
                        ? 'bg-[#42B9FF]/15 text-[#42B9FF] border-[#42B9FF]/30'
                        : 'bg-[#211638] text-[#B6A8D9] border-white/10'
                    }`}
                  >
                    {prov.configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
                <div className="text-[11px] text-[#B6A8D9]">
                  Webhook signature secret:{' '}
                  <span className="font-mono text-slate-200">
                    {prov.webhookConfigured ? 'Set' : 'Missing'}
                  </span>
                </div>
                {prov.missingEnvVars.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {prov.missingEnvVars.map((envVar) => (
                      <code
                        key={envVar}
                        className="px-1.5 py-0.5 rounded bg-[#211638] border border-white/10 font-mono text-[10px] text-[#B6A8D9]"
                      >
                        {envVar}
                      </code>
                    ))}
                  </div>
                )}
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-[#B6A8D9]/80">
                  {prov.setupInstructions.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {github && (
        <GitHubConnectModal
          open={githubConnectOpen}
          onClose={() => setGithubConnectOpen(false)}
          authStatus={github}
          onAuthChanged={(next: GitHubAuthStatus) => {
            setOverview((prev) => (prev ? { ...prev, github: next } : prev));
            onSetGithubConnected(next.connected);
          }}
        />
      )}
    </motion.div>
  );
}
