import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Globe, Info, Plus, Rocket, Trash2 } from 'lucide-react';
import { triggerPreviewDeployment } from '../services/deploymentService';
import type { DeploymentRecord, DomainRecord, EnvVariable, Project } from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';

interface DeploymentsPageProps {
  projects: Project[];
  deployments: DeploymentRecord[];
  envVars: EnvVariable[];
  domains: DomainRecord[];
  onAddDeployment: (record: DeploymentRecord) => void;
  onAddEnvVar: (item: Omit<EnvVariable, 'id' | 'updatedAt'>) => void;
  onDeleteEnvVar: (id: string) => void;
  onAddDomain: (domain: string, projectName: string) => void;
}

type DeployTab = 'history' | 'logs' | 'env' | 'domains';

export function DeploymentsPage({
  projects,
  deployments,
  envVars,
  domains,
  onAddDeployment,
  onAddEnvVar,
  onDeleteEnvVar,
  onAddDomain,
}: DeploymentsPageProps) {
  const [activeTab, setActiveTab] = useState<DeployTab>('history');
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string>(
    deployments[0]?.id ?? ''
  );
  const [isTriggering, setIsTriggering] = useState(false);

  // Env vars state
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [newEnvKey, setNewEnvKey] = useState('');
  const [newEnvVal, setNewEnvVal] = useState('');
  const [newEnvScope, setNewEnvScope] = useState<'Production' | 'Preview' | 'All'>('Production');

  // Domain state
  const [newDomain, setNewDomain] = useState('');
  const [domainProject, setDomainProject] = useState(projects[0]?.name ?? 'LedgerFlow Treasury');

  const activeDeployment =
    deployments.find((d) => d.id === selectedDeploymentId) ?? deployments[0];

  const handleStageDeploy = async () => {
    if (!projects[0]) return;
    setIsTriggering(true);
    try {
      const record = await triggerPreviewDeployment(projects[0], 'Preview');
      onAddDeployment(record);
      setSelectedDeploymentId(record.id);
      setActiveTab('logs');
    } finally {
      setIsTriggering(false);
    }
  };

  const handleAddEnv = (e: FormEvent) => {
    e.preventDefault();
    if (!newEnvKey.trim() || !newEnvVal.trim()) return;
    onAddEnvVar({
      key: newEnvKey.trim().toUpperCase().replace(/\s+/g, '_'),
      value: newEnvVal.trim(),
      environment: newEnvScope,
    });
    setNewEnvKey('');
    setNewEnvVal('');
  };

  const handleAddDomain = (e: FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    onAddDomain(newDomain.trim(), domainProject);
    setNewDomain('');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
            Deployments & Hosting
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Review release manifests, inspect build logs, configure environment variables, and map
            custom domains.
          </p>
        </div>

        <button
          type="button"
          disabled={isTriggering}
          onClick={handleStageDeploy}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0"
        >
          <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isTriggering ? 'Staging Preview...' : 'Stage Preview Deployment'}</span>
        </button>
      </div>

      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs text-blue-200">
        <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
        <span>
          Sandbox deployment console · Connect Cloud Run, Vercel, or Cloudflare to run live builds
        </span>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-zinc-800/80 overflow-x-auto">
        {(
          [
            { id: 'history', label: 'Deployment History' },
            { id: 'logs', label: 'Build Logs' },
            { id: 'env', label: 'Environment Variables' },
            { id: 'domains', label: 'Domains' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* DEPLOYMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0E0E11] text-zinc-400 border-b border-zinc-800/80">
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
              <tbody className="divide-y divide-zinc-800/70">
                {deployments.map((dep) => (
                  <tr key={dep.id} className="hover:bg-zinc-900/40">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-zinc-100">{dep.projectName}</div>
                      <div className="font-mono text-[11px] text-zinc-500 mt-0.5">{dep.url}</div>
                    </td>
                    <td className="px-5 py-3.5 text-zinc-300">{dep.environment}</td>
                    <td className="px-5 py-3.5 font-mono text-zinc-400">
                      {dep.branch} · {dep.commitSha}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={dep.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-zinc-300 tabular-nums">
                      {dep.duration}
                    </td>
                    <td className="px-5 py-3.5 text-right text-zinc-400">{dep.createdAt}</td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDeploymentId(dep.id);
                          setActiveTab('logs');
                        }}
                        className="text-violet-400 hover:text-violet-300 font-medium"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BUILD LOGS */}
      {activeTab === 'logs' && activeDeployment && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl bg-[#111114] border border-zinc-800/80 divide-y divide-zinc-800/70 self-start">
            {deployments.map((dep) => (
              <button
                key={dep.id}
                type="button"
                onClick={() => setSelectedDeploymentId(dep.id)}
                className={`w-full text-left p-4 transition-colors ${
                  activeDeployment.id === dep.id ? 'bg-zinc-800/70' : 'hover:bg-zinc-900/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-100 truncate">
                    {dep.projectName}
                  </span>
                  <StatusBadge status={dep.status} />
                </div>
                <div className="text-[11px] font-mono text-zinc-500 mt-1">
                  {dep.environment} · {dep.commitSha} · {dep.createdAt}
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <div className="px-5 py-3 border-b border-zinc-800/80 flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-200">
                Build Output · {activeDeployment.projectName}
              </span>
              <span className="font-mono text-zinc-500">{activeDeployment.commitSha}</span>
            </div>
            <div className="p-5 bg-[#09090B] font-mono text-xs leading-6 text-zinc-300 space-y-1 overflow-x-auto">
              {activeDeployment.logs.map((line, idx) => (
                <div
                  key={idx}
                  className={line.toLowerCase().includes('error') ? 'text-rose-400' : 'text-zinc-300'}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ENVIRONMENT VARIABLES */}
      {activeTab === 'env' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddEnv}
            className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4">
              <label htmlFor="env-key" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Variable Key
              </label>
              <input
                id="env-key"
                type="text"
                value={newEnvKey}
                onChange={(e) => setNewEnvKey(e.target.value)}
                placeholder="OPENAI_API_KEY"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="md:col-span-4">
              <label htmlFor="env-val" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Value (Local Preview)
              </label>
              <input
                id="env-val"
                type="text"
                value={newEnvVal}
                onChange={(e) => setNewEnvVal(e.target.value)}
                placeholder="Enter value..."
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="env-scope" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Scope
              </label>
              <select
                id="env-scope"
                value={newEnvScope}
                onChange={(e) =>
                  setNewEnvScope(e.target.value as 'Production' | 'Preview' | 'All')
                }
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
              >
                <option value="Production">Production</option>
                <option value="Preview">Preview</option>
                <option value="All">All</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </form>

          <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0E0E11] text-zinc-400 border-b border-zinc-800/80">
                <tr>
                  <th className="px-5 py-3 font-medium">Key</th>
                  <th className="px-5 py-3 font-medium">Value</th>
                  <th className="px-5 py-3 font-medium">Environment</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {envVars.map((item) => {
                  const revealed = !!revealedIds[item.id];
                  return (
                    <tr key={item.id}>
                      <td className="px-5 py-3.5 font-mono text-zinc-100">{item.key}</td>
                      <td className="px-5 py-3.5 font-mono text-zinc-400 max-w-xs truncate">
                        {revealed ? item.value : '••••••••••••••••••••••••'}
                      </td>
                      <td className="px-5 py-3.5 text-zinc-300">{item.environment}</td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={revealed ? 'Hide value' : 'Reveal value'}
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                            }
                            className="p-1.5 text-zinc-400 hover:text-zinc-200 rounded"
                          >
                            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${item.key}`}
                            onClick={() => onDeleteEnvVar(item.id)}
                            className="p-1.5 text-zinc-400 hover:text-rose-400 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
            className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="app.yourdomain.com"
              aria-label="Custom domain name"
              className="flex-1 px-3.5 py-2 text-xs font-mono rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
            <select
              aria-label="Select project for domain"
              value={domainProject}
              onChange={(e) => setDomainProject(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-200 focus:outline-none focus:border-violet-500"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Attach Domain</span>
            </button>
          </form>

          <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0E0E11] text-zinc-400 border-b border-zinc-800/80">
                <tr>
                  <th className="px-5 py-3 font-medium">Domain</th>
                  <th className="px-5 py-3 font-medium">Project</th>
                  <th className="px-5 py-3 font-medium">CNAME Target</th>
                  <th className="px-5 py-3 font-medium">TLS / DNS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {domains.map((dom) => (
                  <tr key={dom.id}>
                    <td className="px-5 py-3.5 font-mono text-zinc-100">{dom.domain}</td>
                    <td className="px-5 py-3.5 text-zinc-300">{dom.projectName}</td>
                    <td className="px-5 py-3.5 font-mono text-zinc-400">{dom.target}</td>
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
