import { useEffect, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  Info,
  Key,
  Loader2,
  Plus,
  Rocket,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { DeploymentRecord, DomainRecord, EnvVariable, Project } from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';

type DeployTab = 'history' | 'logs' | 'env' | 'domains';

type DeploymentTriggerInput =
  | DeploymentRecord
  | {
      projectId: string;
      projectName?: string;
      environment: 'Production' | 'Preview';
      branch?: string;
      mode?: 'vercel' | 'sandbox';
    };

interface DeploymentsPageProps {
  projects: Project[];
  deployments: DeploymentRecord[];
  envVars: EnvVariable[];
  domains: DomainRecord[];
  initialTab?: DeployTab;
  onAddDeployment: (
    record: DeploymentTriggerInput
  ) => Promise<{ ok: boolean; deployment?: DeploymentRecord; error?: string }> | void;
  onAddEnvVar: (
    item: Omit<EnvVariable, 'id' | 'updatedAt'> & { projectId?: string }
  ) => Promise<{ ok: boolean; envVar?: EnvVariable; error?: string }> | void;
  onDeleteEnvVar: (id: string) => Promise<{ ok: boolean; error?: string }> | void;
  onAddDomain: (
    domain: string,
    projectNameOrId: string
  ) => Promise<{ ok: boolean; domain?: DomainRecord; error?: string }> | void;
}

export function DeploymentsPage({
  projects,
  deployments,
  envVars,
  domains,
  initialTab,
  onAddDeployment,
  onAddEnvVar,
  onDeleteEnvVar,
  onAddDomain,
}: DeploymentsPageProps) {
  const [activeTab, setActiveTab] = useState<DeployTab>(initialTab ?? 'history');
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string>(
    deployments[0]?.id ?? ''
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? '');
  const [isTriggering, setIsTriggering] = useState(false);
  const [isSavingEnv, setIsSavingEnv] = useState(false);
  const [deletingEnvId, setDeletingEnvId] = useState<string | null>(null);
  const [isSavingDomain, setIsSavingDomain] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [newEnvKey, setNewEnvKey] = useState('');
  const [newEnvVal, setNewEnvVal] = useState('');
  const [newEnvScope, setNewEnvScope] = useState<'Production' | 'Preview' | 'All'>('Production');

  const [newDomain, setNewDomain] = useState('');
  const [domainProject, setDomainProject] = useState(projects[0]?.id ?? '');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (projects.length === 0) return;
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
    if (!projects.some((p) => p.id === domainProject || p.name === domainProject)) {
      setDomainProject(projects[0].id);
    }
  }, [projects, selectedProjectId, domainProject]);

  const activeDeployment =
    deployments.find((d) => d.id === selectedDeploymentId) ?? deployments[0];
  const targetProject =
    projects.find((p) => p.id === selectedProjectId) ?? projects[0];

  const liveDeploymentsCount = deployments.filter((d) => d.status === 'Live').length;
  const verifiedDomainsCount = domains.filter((d) => d.sslStatus === 'Verified').length;

  const handleStageDeploy = async () => {
    if (!targetProject) {
      setActionError('Create or select a project before staging a deployment.');
      return;
    }
    setIsTriggering(true);
    setActionError(null);
    try {
      const res = await onAddDeployment({
        projectId: targetProject.id,
        projectName: targetProject.name,
        environment: 'Preview',
        branch: targetProject.branch,
      });
      if (res && !res.ok) {
        setActionError(res.error || 'Failed to stage preview deployment.');
        return;
      }
      if (res?.deployment) {
        setSelectedDeploymentId(res.deployment.id);
      }
      setActiveTab('logs');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to stage preview deployment.');
    } finally {
      setIsTriggering(false);
    }
  };

  const handleAddEnv = async (e: FormEvent) => {
    e.preventDefault();
    if (!newEnvKey.trim() || !newEnvVal.trim()) return;
    setIsSavingEnv(true);
    setActionError(null);
    try {
      const res = await onAddEnvVar({
        projectId: targetProject?.id,
        key: newEnvKey.trim().toUpperCase().replace(/\s+/g, '_'),
        value: newEnvVal.trim(),
        environment: newEnvScope,
      });
      if (res && !res.ok) {
        setActionError(res.error || 'Failed to save environment variable.');
        return;
      }
      setNewEnvKey('');
      setNewEnvVal('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save environment variable.');
    } finally {
      setIsSavingEnv(false);
    }
  };

  const handleDeleteEnv = async (id: string) => {
    setDeletingEnvId(id);
    setActionError(null);
    try {
      const res = await onDeleteEnvVar(id);
      if (res && !res.ok) {
        setActionError(res.error || 'Failed to delete environment variable.');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete environment variable.');
    } finally {
      setDeletingEnvId(null);
    }
  };

  const handleAddDomain = async (e: FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    setIsSavingDomain(true);
    setActionError(null);
    try {
      const res = await onAddDomain(newDomain.trim(), domainProject || targetProject?.id || '');
      if (res && !res.ok) {
        setActionError(res.error || 'Failed to attach domain.');
        return;
      }
      setNewDomain('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to attach domain.');
    } finally {
      setIsSavingDomain(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 relative z-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Deployment Center
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Monitor release status, inspect build telemetry, manage environment variables, and verify custom domains.
          </p>
        </div>

        <button
          type="button"
          disabled={isTriggering}
          onClick={handleStageDeploy}
          className="btn-purple-gradient inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {isTriggering ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{isTriggering ? 'Deploying Preview...' : 'Stage Preview Deployment'}</span>
        </button>
      </div>

      {/* Animated Deployment Progress Bar */}
      <AnimatePresence>
        {isTriggering && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-4 rounded-2xl pf-panel border-[#42B9FF]/40 space-y-2.5 shadow-[0_0_30px_rgba(66,185,255,0.16)]"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 text-[#42B9FF] animate-spin" aria-hidden="true" />
                <span>Building &amp; packaging edge bundle for {targetProject?.name || 'project'}...</span>
              </span>
              <span className="font-mono text-[#42B9FF]">DEPLOYING</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#080817] overflow-hidden">
              <motion.div
                initial={{ width: '15%' }}
                animate={{ width: '92%' }}
                transition={{ duration: 1.4, ease: 'easeInOut' }}
                className="h-full rounded-full bg-gradient-to-r from-[#8257FF] to-[#42B9FF]"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overview Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-glass-purple p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#B6A8D9]">
            <span>Deployment Status</span>
            <Activity className="w-4 h-4 text-[#42B9FF]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
            {liveDeploymentsCount} Live
          </div>
          <div className="mt-1 text-[11px] text-[#B6A8D9]">
            {deployments.length} total recorded manifests
          </div>
        </div>

        <div className="card-glass-purple p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#B6A8D9]">
            <span>Latest Build Info</span>
            <Cpu className="w-4 h-4 text-[#42B9FF]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
            {activeDeployment?.duration ?? '—'}
          </div>
          <div className="mt-1 text-[11px] text-[#B6A8D9] truncate font-mono">
            {activeDeployment ? `${activeDeployment.branch} · ${activeDeployment.commitSha}` : 'No builds'}
          </div>
        </div>

        <div className="card-glass-purple p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#B6A8D9]">
            <span>Custom Domains</span>
            <Globe className="w-4 h-4 text-[#8257FF]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
            {domains.length}
          </div>
          <div className="mt-1 text-[11px] text-[#B6A8D9]">
            {verifiedDomainsCount} TLS verified
          </div>
        </div>

        <div className="card-glass-purple p-4 rounded-2xl">
          <div className="flex items-center justify-between text-xs text-[#B6A8D9]">
            <span>Environment Secrets</span>
            <Key className="w-4 h-4 text-[#C4B5FD]" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
            {envVars.length}
          </div>
          <div className="mt-1 text-[11px] text-[#B6A8D9]">Scoped across Production &amp; Preview</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#42B9FF]/10 border border-[#42B9FF]/25 text-xs text-sky-200">
          <Info className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" aria-hidden="true" />
          <span>
            Sandbox deployment console · Connect Cloud Run, Vercel, or Cloudflare to run live builds
          </span>
        </div>

        {projects.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="deploy-target-project" className="text-xs text-[#B6A8D9]">
              Project:
            </label>
            <select
              id="deploy-target-project"
              value={targetProject?.id ?? ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#211638]/90 border border-[#8257FF]/45 text-xs text-[#DDD6FE] flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-[11px] font-medium text-[#42B9FF] hover:text-white shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#17102B]/85 border border-white/[0.08] overflow-x-auto">
        {(
          [
            { id: 'history', label: 'Deployment History' },
            { id: 'logs', label: 'Build Logs' },
            { id: 'env', label: 'Environment Variables' },
            { id: 'domains', label: 'Domains' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="pf-deploy-tab-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8257FF]/25 to-[#42B9FF]/20 border border-[#8257FF]/45"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* DEPLOYMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {deployments.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {deployments.slice(0, 3).map((dep, idx) => (
                <motion.div
                  key={dep.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: idx * 0.04 }}
                  className="card-glass-purple rounded-2xl p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {dep.projectName}
                        </div>
                        <div className="font-mono text-[11px] text-[#B6A8D9] truncate mt-0.5">
                          {dep.url}
                        </div>
                      </div>
                      <StatusBadge status={dep.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#B6A8D9]">
                      <span className="inline-flex items-center gap-1 text-[#DDD6FE]">
                        <GitBranch className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
                        <span>{dep.branch}</span>
                      </span>
                      <span aria-hidden="true" className="text-[#8257FF]/50">
                        ·
                      </span>
                      <span>{dep.commitSha}</span>
                      <span aria-hidden="true" className="text-[#8257FF]/50">
                        ·
                      </span>
                      <span>{dep.environment}</span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[11px] text-[#B6A8D9] tabular-nums">
                      {dep.duration} · {dep.createdAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDeploymentId(dep.id);
                        setActiveTab('logs');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#42B9FF] hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Logs</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          <div className="rounded-2xl pf-panel overflow-hidden">
            {deployments.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <p className="text-sm font-semibold text-white">No deployments recorded yet</p>
                <p className="text-xs text-[#B6A8D9] max-w-sm mx-auto">
                  Stage a preview deployment above to generate build logs and inspect edge telemetry.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#100C20]/95 text-[#B6A8D9] border-b border-white/[0.08]">
                    <tr>
                      <th className="px-5 py-3.5 font-medium">Project</th>
                      <th className="px-5 py-3.5 font-medium">Environment</th>
                      <th className="px-5 py-3.5 font-medium">Branch / Commit</th>
                      <th className="px-5 py-3.5 font-medium">Status</th>
                      <th className="px-5 py-3.5 font-medium text-right">Duration</th>
                      <th className="px-5 py-3.5 font-medium text-right">Created</th>
                      <th className="px-5 py-3.5 font-medium text-right">Logs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {deployments.map((dep) => (
                      <tr key={dep.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-white">{dep.projectName}</div>
                          <div className="font-mono text-[11px] text-[#B6A8D9] mt-0.5">{dep.url}</div>
                        </td>
                        <td className="px-5 py-3.5 text-[#DDD6FE]">{dep.environment}</td>
                        <td className="px-5 py-3.5 font-mono text-[#B6A8D9]">
                          {dep.branch} · {dep.commitSha}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={dep.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-[#EDE9FE] tabular-nums">
                          {dep.duration}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#B6A8D9] tabular-nums">{dep.createdAt}</td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDeploymentId(dep.id);
                              setActiveTab('logs');
                            }}
                            className="text-[#42B9FF] hover:text-[#C4B5FD] font-semibold transition-colors whitespace-nowrap"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BUILD LOGS */}
      {activeTab === 'logs' && (
        activeDeployment ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 rounded-2xl pf-panel p-2 space-y-1.5 self-start overflow-hidden">
              {deployments.map((dep) => {
                const isSelected = activeDeployment.id === dep.id;
                return (
                  <button
                    key={dep.id}
                    type="button"
                    onClick={() => setSelectedDeploymentId(dep.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-[#8257FF]/18 border-[#8257FF]/50 shadow-[0_0_20px_rgba(130,87,255,0.16)]'
                        : 'border-transparent hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white truncate">
                        {dep.projectName}
                      </span>
                      <StatusBadge status={dep.status} />
                    </div>
                    <div className="text-[11px] font-mono text-[#B6A8D9] mt-1">
                      {dep.environment} · {dep.commitSha} · {dep.createdAt}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 rounded-2xl pf-panel overflow-hidden">
              <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between text-xs bg-[#100C20]/90">
                <span className="font-semibold text-white inline-flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                  <span>Build Output · {activeDeployment.projectName}</span>
                </span>
                <span className="font-mono text-[#B6A8D9]">{activeDeployment.commitSha}</span>
              </div>
              <div className="p-5 bg-[#080817] font-mono text-xs leading-6 text-[#DDD6FE] space-y-1 overflow-x-auto">
                {activeDeployment.logs.map((line, idx) => (
                  <div
                    key={idx}
                    className={line.toLowerCase().includes('error') ? 'text-[#C4B5FD]' : 'text-[#DDD6FE]/90'}
                  >
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="pf-panel p-12 rounded-2xl text-center text-xs text-[#B6A8D9]">
            No deployment build logs available yet.
          </div>
        )
      )}

      {/* ENVIRONMENT VARIABLES */}
      {activeTab === 'env' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddEnv}
            className="p-5 rounded-2xl bg-[#211638]/75 backdrop-blur-xl border border-[#8257FF]/20 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4">
              <label htmlFor="env-key" className="block text-xs font-medium text-slate-200 mb-1.5">
                Variable Key
              </label>
              <input
                id="env-key"
                type="text"
                value={newEnvKey}
                onChange={(e) => setNewEnvKey(e.target.value)}
                placeholder="DATABASE_URL"
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div className="md:col-span-4">
              <label htmlFor="env-val" className="block text-xs font-medium text-slate-200 mb-1.5">
                Value (Local Preview)
              </label>
              <input
                id="env-val"
                type="text"
                value={newEnvVal}
                onChange={(e) => setNewEnvVal(e.target.value)}
                placeholder="Enter value..."
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="env-scope" className="block text-xs font-medium text-slate-200 mb-1.5">
                Scope
              </label>
              <select
                id="env-scope"
                value={newEnvScope}
                onChange={(e) =>
                  setNewEnvScope(e.target.value as 'Production' | 'Preview' | 'All')
                }
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              >
                <option value="Production">Production</option>
                <option value="Preview">Preview</option>
                <option value="All">All</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={isSavingEnv || !newEnvKey.trim() || !newEnvVal.trim()}
                className="btn-purple-gradient w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-60"
              >
                {isSavingEnv ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isSavingEnv ? 'Saving...' : 'Add'}</span>
              </button>
            </div>
          </form>

          <div className="rounded-2xl bg-[#211638]/75 backdrop-blur-xl border border-[#8257FF]/20 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#17102B]/85 text-[#B6A8D9] border-b border-white/[0.08]">
                <tr>
                  <th className="px-5 py-3 font-medium">Key</th>
                  <th className="px-5 py-3 font-medium">Value</th>
                  <th className="px-5 py-3 font-medium">Environment</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {envVars.map((item) => {
                  const revealed = !!revealedIds[item.id];
                  const isDeleting = deletingEnvId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-5 py-3.5 font-mono text-white">{item.key}</td>
                      <td className="px-5 py-3.5 font-mono text-[#B6A8D9] max-w-xs truncate">
                        {revealed ? item.value : '••••••••••••••••••••••••'}
                      </td>
                      <td className="px-5 py-3.5 text-slate-200">{item.environment}</td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={revealed ? 'Hide value' : 'Reveal value'}
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                            }
                            className="p-1.5 text-[#B6A8D9] hover:text-[#42B9FF] rounded-lg"
                          >
                            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            aria-label={`Delete ${item.key}`}
                            onClick={() => void handleDeleteEnv(item.id)}
                            className="p-1.5 text-[#B6A8D9] hover:text-[#C4B5FD] rounded-lg disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DOMAINS */}
      {activeTab === 'domains' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddDomain}
            className="p-5 rounded-2xl bg-[#211638]/75 backdrop-blur-xl border border-[#8257FF]/20 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="app.yourdomain.com"
              aria-label="Custom domain name"
              className="flex-1 px-3.5 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
            />
            <select
              aria-label="Select project for domain"
              value={domainProject}
              onChange={(e) => setDomainProject(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={isSavingDomain || !newDomain.trim()}
              className="btn-purple-gradient inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-xl whitespace-nowrap disabled:opacity-60"
            >
              {isSavingDomain ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isSavingDomain ? 'Attaching...' : 'Attach Domain'}</span>
            </button>
          </form>

          <div className="rounded-2xl bg-[#211638]/75 backdrop-blur-xl border border-[#8257FF]/20 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#17102B]/85 text-[#B6A8D9] border-b border-white/[0.08]">
                <tr>
                  <th className="px-5 py-3 font-medium">Domain</th>
                  <th className="px-5 py-3 font-medium">Project</th>
                  <th className="px-5 py-3 font-medium">CNAME Target</th>
                  <th className="px-5 py-3 font-medium">TLS / DNS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {domains.map((dom) => (
                  <tr key={dom.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="px-5 py-3.5 font-mono text-white">{dom.domain}</td>
                    <td className="px-5 py-3.5 text-slate-200">{dom.projectName}</td>
                    <td className="px-5 py-3.5 font-mono text-[#B6A8D9]">{dom.target}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={dom.sslStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
