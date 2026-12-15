import { useEffect, useState } from 'react';
import { Activity, Check, Copy, Lock, RefreshCw } from 'lucide-react';
import { fetchApiUsageMetrics } from '../../services/databaseService';
import type { ApiUsageStat, DatabaseTable } from '../../types';

interface ApiManagementPanelProps {
  scopeName: string;
  schemaName: string;
  tables: DatabaseTable[];
  projectRef: string | null;
}

export function ApiManagementPanel({
  scopeName,
  schemaName,
  tables,
  projectRef,
}: ApiManagementPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [usageStats, setUsageStats] = useState<ApiUsageStat[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const stats = await fetchApiUsageMetrics();
      setUsageStats(stats);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

  const copySnippet = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(id);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const baseApiHost = projectRef ? `https://${projectRef}.supabase.co` : 'https://<PROJECT_REF>.supabase.co';
  const primaryTable = tables[0]?.name || 'records';

  const snippets = [
    {
      id: 'rest-get',
      title: `List ${primaryTable} (REST GET)`,
      authNote: 'Requires apikey + User Bearer JWT (enforces Row Level Security)',
      code: `curl -X GET "${baseApiHost}/rest/v1/${primaryTable}?select=*" \\\n  -H "Accept-Profile: ${schemaName}" \\\n  -H "apikey: <SUPABASE_ANON_KEY>" \\\n  -H "Authorization: Bearer <USER_ACCESS_TOKEN>"`,
    },
    {
      id: 'rest-post',
      title: `Insert into ${primaryTable} (REST POST)`,
      authNote: 'Requires RLS INSERT policy + authenticated user session',
      code: `curl -X POST "${baseApiHost}/rest/v1/${primaryTable}" \\\n  -H "Content-Profile: ${schemaName}" \\\n  -H "Content-Type: application/json" \\\n  -H "apikey: <SUPABASE_ANON_KEY>" \\\n  -H "Authorization: Bearer <USER_ACCESS_TOKEN>" \\\n  -d '{"name": "Example item"}'`,
    },
    {
      id: 'sdk-ts',
      title: 'TypeScript Client Query (Server / Scoped Client)',
      authNote: 'Never use SUPABASE_SERVICE_ROLE_KEY in browser code',
      code: `const { data, error } = await supabase\n  .schema('${schemaName}')\n  .from('${primaryTable}')\n  .select('*')\n  .limit(25);`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Endpoints Reference */}
      <div className="rounded-2xl card-glass-purple overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Auto-Generated Backend API Endpoints · {scopeName}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              REST, Auth, and Storage endpoints derived from schema{' '}
              <span className="font-mono text-[#38BDF8]">{schemaName}</span>.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>RLS &amp; Bearer Auth Required</span>
          </span>
        </div>

        <div className="divide-y divide-white/10 text-xs">
          {tables.length === 0 ? (
            <div className="px-5 py-4 text-slate-500">
              Create tables in this database scope to generate table REST endpoints.
            </div>
          ) : (
            tables.map((t) => (
              <div key={t.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-[#38BDF8]">GET / POST / PATCH / DELETE</span>
                  <span className="text-slate-200">/rest/v1/{t.name}</span>
                </div>
                <span className="text-slate-400">
                  {t.rlsEnabled ? 'JWT + RLS Policy Enforced' : 'Anon Key Permitted'}
                </span>
              </div>
            ))
          )}
          <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
            <div className="flex items-center gap-3 font-mono">
              <span className="text-[#8B5CF6]">POST</span>
              <span className="text-slate-200">/auth/v1/token · /auth/v1/signup</span>
            </div>
            <span className="text-slate-400">Public Auth Endpoints</span>
          </div>
          <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
            <div className="flex items-center gap-3 font-mono">
              <span className="text-emerald-400">GET / POST</span>
              <span className="text-slate-200">/storage/v1/object/&lt;bucket&gt;/&lt;path&gt;</span>
            </div>
            <span className="text-slate-400">Bucket Access &amp; Signed URLs</span>
          </div>
        </div>
      </div>

      {/* Request Examples */}
      <div className="space-y-3">
        {snippets.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl card-glass-purple overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-white">{item.title}</span>
                <span className="text-[11px] text-slate-400 ml-3">{item.authNote}</span>
              </div>
              <button
                type="button"
                onClick={() => copySnippet(item.id, item.code)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
              >
                {copiedKey === item.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-300 bg-[#080B14] overflow-x-auto">
              <code>{item.code}</code>
            </pre>
          </div>
        ))}
      </div>

      {/* API Usage Monitoring */}
      <div className="rounded-2xl card-glass-purple overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <Activity className="w-4 h-4 text-[#8B5CF6]" aria-hidden="true" />
            <span>Backend API Usage Monitoring</span>
          </div>
          <button
            type="button"
            onClick={loadStats}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {usageStats.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No backend database proxy calls recorded in this server session yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#080B14]/70 text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Method</th>
                  <th className="px-5 py-2.5 font-medium">Endpoint</th>
                  <th className="px-5 py-2.5 font-medium">Requests</th>
                  <th className="px-5 py-2.5 font-medium">Errors</th>
                  <th className="px-5 py-2.5 font-medium">Avg Latency</th>
                  <th className="px-5 py-2.5 font-medium">Last Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {usageStats.map((stat) => (
                  <tr key={`${stat.method}_${stat.endpoint}`} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-5 py-2.5 font-mono text-[#38BDF8]">{stat.method}</td>
                    <td className="px-5 py-2.5 font-mono text-slate-200">{stat.endpoint}</td>
                    <td className="px-5 py-2.5 font-mono tabular-nums text-slate-300">
                      {stat.requests}
                    </td>
                    <td className="px-5 py-2.5 font-mono tabular-nums text-rose-300">
                      {stat.errors}
                    </td>
                    <td className="px-5 py-2.5 font-mono tabular-nums text-slate-400">
                      {stat.avgLatencyMs} ms
                    </td>
                    <td className="px-5 py-2.5 font-mono text-slate-500">{stat.lastCalledAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
