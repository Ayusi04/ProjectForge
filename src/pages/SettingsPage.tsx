import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { fetchGitHubAuthStatus } from '../services/githubService';
import { fetchDatabaseStatus } from '../services/supabaseService';
import type {
  AIModelId,
  AIModelOption,
  CloudProviderInfo,
  GitHubAuthStatus,
  SupabaseConnectionStatus,
  UserProfile,
} from '../types';

interface SettingsPageProps {
  user: UserProfile;
  models: AIModelOption[];
  cloudProviders: CloudProviderInfo[];
  selectedModel: AIModelId;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onSelectModel: (modelId: AIModelId) => void;
  onResetWorkspace: () => void;
  onOpenIntegrations: () => void;
}

export function SettingsPage({
  user,
  models,
  cloudProviders,
  selectedModel,
  onUpdateUser,
  onSelectModel,
  onResetWorkspace,
  onOpenIntegrations,
}: SettingsPageProps) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [savedNotice, setSavedNotice] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseConnectionStatus | null>(null);
  const [githubStatus, setGithubStatus] = useState<GitHubAuthStatus | null>(null);
  const selectedModelOption = models.find((m) => m.id === selectedModel);

  useEffect(() => {
    let active = true;
    fetchDatabaseStatus().then((res) => {
      if (active) setSupabaseStatus(res.status);
    });
    fetchGitHubAuthStatus().then((res) => {
      if (active) setGithubStatus(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onUpdateUser({ name: name.trim() || user.name, role: role.trim() || user.role });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
          Workspace Settings
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Configure your developer profile, default AI model routing, and server provider status.
        </p>
      </div>

      {/* Profile Form */}
      <form
        onSubmit={handleSave}
        className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-5"
      >
        <h2 className="font-display text-base font-semibold text-zinc-100">Developer Profile</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Display Name
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label htmlFor="set-role" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Role
            </label>
            <input
              id="set-role"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div>
          <label htmlFor="set-model" className="block text-xs font-medium text-zinc-300 mb-1.5">
            Default AI Builder Model
          </label>
          <select
            id="set-model"
            value={selectedModel}
            onChange={(e) => onSelectModel(e.target.value as AIModelId)}
            className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.providerLabel}) —{' '}
                {m.configured
                  ? m.isDefault
                    ? 'Default Provider · Ready'
                    : 'Configured'
                  : m.optional
                    ? `Optional · Configure ${m.envVarName} later`
                    : `Requires ${m.envVarName}`}
              </option>
            ))}
          </select>

          {selectedModelOption && !selectedModelOption.configured && (
            <div className="mt-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium">
                    {selectedModelOption.providerLabel} is not configured
                  </p>
                  <p className="text-[11px] text-amber-200/80 mt-0.5">
                    {selectedModelOption.optional
                      ? `${selectedModelOption.providerLabel} is an optional integration. Configure ${selectedModelOption.envVarName} on the server later, or keep Gemini selected as your default provider.`
                      : `Set ${selectedModelOption.envVarName} in Settings > Secrets on the server.`}
                  </p>
                </div>
              </div>
              {selectedModelOption.provider !== 'gemini' && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectModel(models.find((m) => m.isDefault)?.id ?? 'gemini-4-hydrogen')
                  }
                  className="px-2.5 py-1 text-[11px] font-medium rounded bg-amber-400/15 border border-amber-400/30 text-amber-100 hover:bg-amber-400/25 whitespace-nowrap shrink-0"
                >
                  Use Gemini Default
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Preferences saved to workspace</span>
            </span>
          ) : (
            <span className="text-xs text-zinc-500">Signed in as {user.email}</span>
          )}

          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap"
          >
            Save Changes
          </button>
        </div>
      </form>

      {/* Server Provider Status */}
      <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            AI Provider &amp; Runtime Readiness
          </h2>
          <button
            type="button"
            onClick={onOpenIntegrations}
            className="px-3 py-1.5 text-xs font-medium text-violet-200 rounded-lg bg-violet-500/15 border border-violet-500/40 hover:bg-violet-500/25 transition-colors"
          >
            Configure Supabase &amp; GitHub
          </button>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Provider credentials are evaluated strictly on the server via environment secrets. No API
          keys are transmitted to or stored in the browser.
        </p>

        <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80 text-xs">
          {(['Google Gemini', 'OpenAI', 'Anthropic'] as const).map((label) => {
            const sample = models.find((m) => m.providerLabel === label);
            const active = sample?.configured ?? false;
            const isOptional = sample?.optional ?? label !== 'Google Gemini';
            return (
              <div key={label} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="text-zinc-200 font-medium">
                    {label}{' '}
                    <span className="text-[11px] font-normal text-zinc-500">
                      {label === 'Google Gemini' ? '(Default)' : '(Optional)'}
                    </span>
                  </span>
                </div>
                <span
                  className={
                    active
                      ? 'text-emerald-400'
                      : isOptional
                        ? 'text-zinc-400'
                        : 'text-amber-400'
                  }
                >
                  {active
                    ? `Connected (${sample?.envVarName})`
                    : isOptional
                      ? `Optional integration · Not configured (${sample?.envVarName ?? ''})`
                      : `Server secret ${sample?.envVarName ?? ''} not configured`}
                </span>
              </div>
            );
          })}
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <span className="text-zinc-200 font-medium">
                Cloud Execution{' '}
                <span className="text-[11px] font-normal text-zinc-500">(Optional)</span>
              </span>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Remote sandbox execution for full-stack containers; core IDE runs independently
              </p>
            </div>
            <span
              className={
                cloudProviders.some((cp) => cp.configured)
                  ? 'text-emerald-400 shrink-0'
                  : 'text-zinc-400 shrink-0'
              }
            >
              {cloudProviders.some((cp) => cp.configured)
                ? 'Configured'
                : 'Not configured · Configure later'}
            </span>
          </div>
          {cloudProviders.map((cp) => (
            <div key={cp.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <span className="text-zinc-200 font-medium">
                  {cp.name}{' '}
                  <span className="text-[11px] font-normal text-zinc-500">(Optional)</span>
                </span>
                <p className="text-[11px] text-zinc-500 mt-0.5">{cp.description}</p>
              </div>
              <span className={cp.configured ? 'text-emerald-400 shrink-0' : 'text-zinc-400 shrink-0'}>
                {cp.configured
                  ? `Connected (${cp.envVarName})`
                  : `Optional · Configure later (${cp.envVarName})`}
              </span>
            </div>
          ))}
          <div className="py-3 flex items-center justify-between">
            <span className="text-zinc-200 font-medium">React Preview Sandbox</span>
            <span className="text-emerald-400">Active (Isolated iframe bundler)</span>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <span className="text-zinc-200 font-medium">
                Supabase Database &amp; Auth{' '}
                <span className="text-[11px] font-normal text-zinc-500">(Optional)</span>
              </span>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Live Postgres, Visual Table Editor, Auth Admin, and Storage Buckets
              </p>
            </div>
            <span className={supabaseStatus?.connected ? 'text-emerald-400 shrink-0' : 'text-zinc-400 shrink-0'}>
              {supabaseStatus?.connected
                ? `Connected${supabaseStatus.projectRef ? ` (${supabaseStatus.projectRef})` : ''}`
                : 'Not Configured · Configure later in Settings > Secrets'}
            </span>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <span className="text-zinc-200 font-medium">
                GitHub OAuth &amp; Repository Sync{' '}
                <span className="text-[11px] font-normal text-zinc-500">(Optional)</span>
              </span>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                OAuth authentication, repository import, branch compare, push/pull, and AI commit workflow
              </p>
            </div>
            <span
              className={
                githubStatus?.connected
                  ? 'text-emerald-400 shrink-0'
                  : githubStatus?.configured
                    ? 'text-zinc-300 shrink-0'
                    : 'text-zinc-400 shrink-0'
              }
            >
              {githubStatus?.connected && githubStatus.user
                ? `Connected (@${githubStatus.user.login})`
                : githubStatus?.configured
                  ? 'Configured · Not connected'
                  : 'Not Configured · Set GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET'}
            </span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span className="text-zinc-200 font-medium">Deployments</span>
            <span className="text-zinc-400">Preview staging manifests · Ready for hosting integration</span>
          </div>
        </div>
      </div>

      {/* Reset Local Demo Data */}
      <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-zinc-100">
            Reset Local Sample Data
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Restore initial sample projects, files, schemas, and deployment records in browser storage.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-200 rounded-lg border border-zinc-800 hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Reset Demo Data</span>
        </button>
      </div>
    </div>
  );
}
