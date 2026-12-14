import { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  HardDrive,
  Info,
  KeyRound,
  Play,
  Plus,
  ShieldCheck,
  Table2,
  Terminal,
} from 'lucide-react';
import { runSqlPreviewQuery, type SqlPreviewResult } from '../services/databaseService';
import type {
  AuthProviderConfig,
  DatabaseTable,
  DatabaseUserRecord,
  StorageBucket,
} from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';

interface DatabasePageProps {
  tables: DatabaseTable[];
  authProviders: AuthProviderConfig[];
  dbUsers: DatabaseUserRecord[];
  storageBuckets: StorageBucket[];
  onToggleProvider: (providerId: string) => void;
  onInsertRow: (tableId: string, row: Record<string, string | number | boolean | null>) => void;
}

type DbTab = 'overview' | 'tables' | 'sql' | 'auth' | 'storage' | 'api';

export function DatabasePage({
  tables,
  authProviders,
  dbUsers,
  storageBuckets,
  onToggleProvider,
  onInsertRow,
}: DatabasePageProps) {
  const [activeTab, setActiveTab] = useState<DbTab>('overview');
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id ?? '');
  const [sqlText, setSqlText] = useState<string>(
    'SELECT id, name, framework, status, created_at FROM projects;'
  );
  const [sqlResult, setSqlResult] = useState<SqlPreviewResult | null>(null);
  const [isRunningSql, setIsRunningSql] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? tables[0];

  const handleRunSql = async () => {
    setIsRunningSql(true);
    try {
      const result = await runSqlPreviewQuery(sqlText, tables);
      setSqlResult(result);
    } finally {
      setIsRunningSql(false);
    }
  };

  const handleAddSampleRow = () => {
    if (!selectedTable) return;
    if (selectedTable.name === 'projects') {
      onInsertRow(selectedTable.id, {
        id: `${Math.random().toString(16).slice(2, 10)}-4f1a`,
        owner_id: 'usr_01',
        name: `Preview App ${selectedTable.rows.length + 1}`,
        framework: 'React + Vite',
        status: 'Draft',
        created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      });
    } else if (selectedTable.name === 'deployments') {
      onInsertRow(selectedTable.id, {
        id: `dep_${Math.floor(1000 + Math.random() * 9000)}`,
        project_id: '8a19c20e-4f1a',
        commit_sha: Math.random().toString(16).slice(2, 9),
        environment: 'Preview',
        duration_ms: 12450,
        deployed_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      });
    } else {
      onInsertRow(selectedTable.id, {
        id: 1050 + selectedTable.rows.length,
        actor_email: 'daniel@northstarlabs.dev',
        event_type: 'row.preview_insert',
        target_resource: `${selectedTable.schema}.${selectedTable.name}`,
        occurred_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      });
    }
  };

  const copySnippet = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(id);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const tabs: { id: DbTab; label: string; icon: typeof Database }[] = [
    { id: 'overview', label: 'Overview', icon: Database },
    { id: 'tables', label: 'Tables', icon: Table2 },
    { id: 'sql', label: 'SQL Editor', icon: Terminal },
    { id: 'auth', label: 'Authentication', icon: KeyRound },
    { id: 'storage', label: 'Storage', icon: HardDrive },
    { id: 'api', label: 'API Overview', icon: ShieldCheck },
  ];

  const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
            Database Studio
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Inspect relational tables, preview SQL queries, configure authentication, and browse
            storage buckets.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs text-blue-200">
          <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
          <span>Local schema preview · Connect cloud Postgres/Firebase to provision live</span>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-zinc-800/80 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl bg-[#111114] border border-zinc-800/80 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80">
            <div className="p-5">
              <div className="text-xs text-zinc-400">Schema Tables</div>
              <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
                {tables.length}
              </div>
              <div className="text-xs text-zinc-500 mt-1">public & audit schemas</div>
            </div>
            <div className="p-5">
              <div className="text-xs text-zinc-400">Estimated Rows</div>
              <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
                {totalRows}
              </div>
              <div className="text-xs text-zinc-500 mt-1">Indexed preview records</div>
            </div>
            <div className="p-5">
              <div className="text-xs text-zinc-400">Auth Providers</div>
              <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
                {authProviders.filter((p) => p.enabled).length} / {authProviders.length}
              </div>
              <div className="text-xs text-zinc-500 mt-1">Active configurations</div>
            </div>
            <div className="p-5">
              <div className="text-xs text-zinc-400">Storage Buckets</div>
              <div className="font-display text-2xl font-semibold text-zinc-50 mt-2 tabular-nums">
                {storageBuckets.length}
              </div>
              <div className="text-xs text-zinc-500 mt-1">156.8 MB allocated</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-800/80 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-zinc-100">
                Schema Summary
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('tables')}
                className="text-xs font-medium text-violet-400 hover:text-violet-300"
              >
                Open Table Browser
              </button>
            </div>
            <div className="divide-y divide-zinc-800/70">
              {tables.map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div>
                    <span className="font-mono text-zinc-200">
                      {t.schema}.{t.name}
                    </span>
                    <span className="text-zinc-500 ml-3">
                      {t.columns.length} columns · {t.rlsEnabled ? 'RLS enabled' : 'RLS off'}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-zinc-400 font-mono tabular-nums">
                    <span>{t.rowCount} rows</span>
                    <span>{t.sizeLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TABLES */}
      {activeTab === 'tables' && selectedTable && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-3 rounded-xl bg-[#111114] border border-zinc-800/80 p-3 space-y-1 self-start">
            <div className="px-2.5 py-2 text-xs font-medium text-zinc-400">Tables</div>
            {tables.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTableId(t.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs rounded-lg transition-colors ${
                  selectedTable.id === t.id
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
                }`}
              >
                <span className="font-mono truncate">
                  {t.schema}.{t.name}
                </span>
                <span className="text-[11px] text-zinc-500 tabular-nums">{t.rowCount}</span>
              </button>
            ))}
          </div>

          <div className="lg:col-span-9 space-y-5 min-w-0">
            <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-sm font-medium text-zinc-100">
                    {selectedTable.schema}.{selectedTable.name}
                  </span>
                  <span className="text-xs text-zinc-500 ml-3">
                    {selectedTable.rlsEnabled ? 'Row-Level Security Enabled' : 'Public Access'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddSampleRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#09090B] border border-zinc-800 hover:border-zinc-700 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Insert Preview Row</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0E0E11] text-zinc-400 border-b border-zinc-800/80">
                    <tr>
                      {selectedTable.columns.map((col) => (
                        <th key={col.name} className="px-4 py-3 font-mono font-medium whitespace-nowrap">
                          {col.name}{' '}
                          <span className="text-zinc-600 font-normal">({col.type})</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {selectedTable.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-zinc-900/40">
                        {selectedTable.columns.map((col) => (
                          <td
                            key={col.name}
                            className="px-4 py-3 font-mono text-zinc-300 whitespace-nowrap tabular-nums"
                          >
                            {String(row[col.name] ?? 'null')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SQL EDITOR */}
      {activeTab === 'sql' && (
        <div className="space-y-5">
          <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <div className="px-5 py-3 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-zinc-300">SQL Query Preview</span>
                <button
                  type="button"
                  onClick={() => setSqlText('SELECT * FROM projects;')}
                  className="text-[11px] font-mono text-zinc-400 hover:text-zinc-200 px-2 py-0.5 rounded bg-[#09090B] border border-zinc-800"
                >
                  projects
                </button>
                <button
                  type="button"
                  onClick={() => setSqlText('SELECT * FROM deployments;')}
                  className="text-[11px] font-mono text-zinc-400 hover:text-zinc-200 px-2 py-0.5 rounded bg-[#09090B] border border-zinc-800"
                >
                  deployments
                </button>
                <button
                  type="button"
                  onClick={() => setSqlText('SELECT * FROM workspace_events;')}
                  className="text-[11px] font-mono text-zinc-400 hover:text-zinc-200 px-2 py-0.5 rounded bg-[#09090B] border border-zinc-800"
                >
                  workspace_events
                </button>
              </div>

              <button
                type="button"
                disabled={isRunningSql}
                onClick={handleRunSql}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isRunningSql ? 'Running...' : 'Run Preview Query'}</span>
              </button>
            </div>

            <textarea
              rows={6}
              value={sqlText}
              onChange={(e) => setSqlText(e.target.value)}
              spellCheck={false}
              aria-label="SQL query editor"
              className="w-full p-4 bg-[#09090B] font-mono text-xs leading-6 text-zinc-200 focus:outline-none resize-y"
            />
          </div>

          {sqlResult && (
            <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
              <div className="px-5 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-3 text-xs">
                <span className={sqlResult.isError ? 'text-rose-400' : 'text-zinc-300'}>
                  {sqlResult.executionNote}
                </span>
                <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                  {sqlResult.durationMs} ms
                </span>
              </div>

              {sqlResult.columns.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#0E0E11] text-zinc-400 border-b border-zinc-800/80">
                      <tr>
                        {sqlResult.columns.map((col) => (
                          <th key={col} className="px-4 py-2.5 font-mono font-medium">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {sqlResult.rows.map((row, idx) => (
                        <tr key={idx}>
                          {sqlResult.columns.map((col) => (
                            <td key={col} className="px-4 py-2.5 font-mono text-zinc-300">
                              {String(row[col] ?? 'null')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AUTHENTICATION */}
      {activeTab === 'auth' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {authProviders.map((provider) => (
              <div
                key={provider.id}
                className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 flex items-center justify-between gap-4"
              >
                <div>
                  <h3 className="text-sm font-medium text-zinc-100">{provider.name}</h3>
                  <p className="text-xs text-zinc-400 mt-1">{provider.note}</p>
                  <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {provider.usersCount} sample identities
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleProvider(provider.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    provider.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#09090B] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {provider.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-800/80 text-sm font-medium text-zinc-100">
              Directory Users
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E0E11] text-zinc-400 border-b border-zinc-800/80">
                  <tr>
                    <th className="px-5 py-3 font-medium">User ID</th>
                    <th className="px-5 py-3 font-medium">Email</th>
                    <th className="px-5 py-3 font-medium">Provider</th>
                    <th className="px-5 py-3 font-medium">Last Sign-In</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {dbUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-3 font-mono text-zinc-400">{u.id}</td>
                      <td className="px-5 py-3 text-zinc-200">{u.email}</td>
                      <td className="px-5 py-3 text-zinc-400">{u.provider}</td>
                      <td className="px-5 py-3 text-zinc-400">{u.lastSignIn}</td>
                      <td className="px-5 py-3">
                        <StatusBadge status={u.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* STORAGE */}
      {activeTab === 'storage' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {storageBuckets.map((bucket) => (
            <div
              key={bucket.id}
              className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-mono text-sm font-medium text-zinc-100">{bucket.name}</h3>
                <span className="text-xs text-zinc-400">{bucket.visibility}</span>
              </div>
              <div className="space-y-1.5 text-xs text-zinc-400">
                <div className="flex justify-between">
                  <span>Objects</span>
                  <span className="font-mono text-zinc-200 tabular-nums">{bucket.objectCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Size</span>
                  <span className="font-mono text-zinc-200 tabular-nums">{bucket.sizeLabel}</span>
                </div>
                <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500">
                  Allowed: {bucket.allowedMime}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* API OVERVIEW */}
      {activeTab === 'api' && (
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Auto-Generated REST & SDK Endpoints
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Preview endpoint specifications derived from your local schema definitions.
            </p>
          </div>

          <div className="space-y-3">
            {[
              {
                id: 'rest',
                title: 'Fetch Projects (REST)',
                code: `curl -X GET "https://api.projectforge.internal/rest/v1/projects?select=*" \\\n  -H "Authorization: Bearer <PROJECT_ANON_KEY>"`,
              },
              {
                id: 'sdk',
                title: 'Query via TypeScript Client',
                code: `const { data, error } = await db\n  .from('projects')\n  .select('id, name, status')\n  .order('created_at', { ascending: false });`,
              },
            ].map((item) => (
              <div
                key={item.id}
                className="rounded-lg bg-[#09090B] border border-zinc-800/80 overflow-hidden"
              >
                <div className="px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-300">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => copySnippet(item.id, item.code)}
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    {copiedKey === item.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 text-xs font-mono text-zinc-300 overflow-x-auto">
                  <code>{item.code}</code>
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
