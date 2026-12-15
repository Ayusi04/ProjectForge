import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Database,
  HardDrive,
  KeyRound,
  Layers,
  Plug,
  Plus,
  ShieldCheck,
  Sparkles,
  Table2,
  Terminal,
} from 'lucide-react';
import { AiDatabaseAssistantPanel } from '../components/database/AiDatabaseAssistantPanel';
import { ApiManagementPanel } from '../components/database/ApiManagementPanel';
import { AuthManagementPanel } from '../components/database/AuthManagementPanel';
import { ConnectSupabaseModal } from '../components/database/ConnectSupabaseModal';
import { CreateDatabaseModal } from '../components/database/CreateDatabaseModal';
import { SqlEditorPanel } from '../components/database/SqlEditorPanel';
import { StorageManagementPanel } from '../components/database/StorageManagementPanel';
import { VisualTableEditor } from '../components/database/VisualTableEditor';
import { fetchLiveTables } from '../services/databaseService';
import {
  fetchDatabaseStatus,
  testSupabaseConnection,
  type DatabaseProviderOption,
} from '../services/supabaseService';
import type {
  AuthProviderConfig,
  DatabaseActivityEvent,
  DatabaseMigration,
  DatabaseProviderId,
  DatabaseTable,
  DatabaseUserRecord,
  PasswordPolicyConfig,
  Project,
  ProjectDatabaseInstance,
  SqlQueryHistoryItem,
  StorageBucket,
  SupabaseConnectionStatus,
} from '../types';

interface DatabasePageProps {
  projects: Project[];
  projectDatabases: ProjectDatabaseInstance[];
  activeDatabaseId: string;
  authProviders: AuthProviderConfig[];
  passwordPolicy: PasswordPolicyConfig;
  dbUsers: DatabaseUserRecord[];
  storageBuckets: StorageBucket[];
  onSelectDatabase: (databaseId: string) => void;
  onCreateDatabase: (input: {
    projectId: string;
    name: string;
    schemaName: string;
    provider: DatabaseProviderId;
    region: string;
  }) => void;
  onUpdateDatabase: (
    databaseId: string,
    updater: (db: ProjectDatabaseInstance) => ProjectDatabaseInstance
  ) => void;
  onToggleProvider: (providerId: string) => void;
  onUpdateProviderConfig: (providerId: string, patch: Partial<AuthProviderConfig>) => void;
  onUpdatePasswordPolicy: (patch: Partial<PasswordPolicyConfig>) => void;
}

type DbTab = 'overview' | 'tables' | 'sql' | 'ai' | 'auth' | 'storage' | 'api';

const INITIAL_STATUS: SupabaseConnectionStatus = {
  provider: 'supabase',
  connected: false,
  sqlConnected: false,
  urlConfigured: false,
  anonKeyConfigured: false,
  serviceRoleConfigured: false,
  dbUrlConfigured: false,
  projectRef: null,
  databaseSizeBytes: null,
  databaseSizeLabel: 'Not Configured',
  latencyMs: null,
};

export function DatabasePage({
  projects,
  projectDatabases,
  activeDatabaseId,
  authProviders,
  passwordPolicy,
  dbUsers,
  storageBuckets,
  onSelectDatabase,
  onCreateDatabase,
  onUpdateDatabase,
  onToggleProvider,
  onUpdateProviderConfig,
  onUpdatePasswordPolicy,
}: DatabasePageProps) {
  const [activeTab, setActiveTab] = useState<DbTab>('overview');
  const [connStatus, setConnStatus] = useState<SupabaseConnectionStatus>(INITIAL_STATUS);
  const [providers, setProviders] = useState<DatabaseProviderOption[]>([]);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [createDbModalOpen, setCreateDbModalOpen] = useState(false);
  const [liveTables, setLiveTables] = useState<DatabaseTable[] | null>(null);

  const activeDb =
    projectDatabases.find((d) => d.id === activeDatabaseId) ?? projectDatabases[0];
  const platformDbs = projectDatabases.filter((d) => d.scope === 'platform');
  const userProjectDbs = projectDatabases.filter((d) => d.scope === 'project');

  const refreshLiveTables = useCallback(async () => {
    if (!connStatus.sqlConnected || !activeDb) {
      setLiveTables(null);
      return;
    }
    const res = await fetchLiveTables(activeDb.schemaName);
    if (res.ok && res.data) {
      setLiveTables(res.data.tables);
    }
  }, [connStatus.sqlConnected, activeDb]);

  const loadStatus = useCallback(async () => {
    const res = await fetchDatabaseStatus();
    setConnStatus(res.status);
    setProviders(res.providers);
  }, []);

  const handleVerifyConnection = useCallback(async () => {
    const res = await testSupabaseConnection();
    setConnStatus(res.status);
    setProviders(res.providers);
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    void refreshLiveTables();
  }, [refreshLiveTables]);

  if (!activeDb) return null;

  const effectiveTables = connStatus.sqlConnected && liveTables !== null ? liveTables : activeDb.tables;
  const totalRows = effectiveTables.reduce((sum, t) => sum + t.rowCount, 0);

  const appendActivity = (
    db: ProjectDatabaseInstance,
    action: string,
    target: string,
    status: DatabaseActivityEvent['status']
  ): DatabaseActivityEvent[] => [
    {
      id: `act_${Date.now()}`,
      actor: 'Workspace Owner',
      action,
      target,
      status,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
    ...db.activityLog,
  ];

  const handleUpdateTables = (
    updater: (prev: DatabaseTable[]) => DatabaseTable[],
    activityAction: string,
    target: string
  ) => {
    onUpdateDatabase(activeDb.id, (db) => ({
      ...db,
      tables: updater(db.tables),
      activityLog: appendActivity(db, activityAction, target, connStatus.sqlConnected ? 'Live' : 'Draft'),
    }));
  };

  const handleRecordQuery = (item: SqlQueryHistoryItem) => {
    onUpdateDatabase(activeDb.id, (db) => ({
      ...db,
      queryHistory: [item, ...db.queryHistory].slice(0, 40),
      activityLog: appendActivity(
        db,
        'sql.execute',
        item.sql.slice(0, 48),
        item.status === 'executed' ? 'Live' : item.status === 'not_connected' ? 'Blocked' : 'Draft'
      ),
    }));
  };

  const handleStageMigration = (
    migration: DatabaseMigration,
    generatedTables: DatabaseTable[]
  ) => {
    onUpdateDatabase(activeDb.id, (db) => {
      const existingNames = new Set(db.tables.map((t) => `${t.schema}.${t.name}`));
      const newTables = generatedTables.filter((t) => !existingNames.has(`${t.schema}.${t.name}`));
      return {
        ...db,
        tables: [...db.tables, ...newTables],
        migrations: [migration, ...db.migrations],
        activityLog: appendActivity(
          db,
          migration.status === 'applied' ? 'migration.applied' : 'migration.staged',
          migration.name,
          migration.status === 'applied' ? 'Live' : 'Draft'
        ),
      };
    });
  };

  const handleMarkMigrationApplied = (migrationId: string) => {
    onUpdateDatabase(activeDb.id, (db) => ({
      ...db,
      migrations: db.migrations.map((m) =>
        m.id === migrationId
          ? {
              ...m,
              status: 'applied',
              appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            }
          : m
      ),
      activityLog: appendActivity(db, 'migration.applied', migrationId, 'Live'),
    }));
  };

  const handleRejectMigration = (migrationId: string) => {
    onUpdateDatabase(activeDb.id, (db) => ({
      ...db,
      migrations: db.migrations.map((m) =>
        m.id === migrationId ? { ...m, status: 'rejected' } : m
      ),
    }));
  };

  const tabs: { id: DbTab; label: string; icon: typeof Database }[] = [
    { id: 'overview', label: 'Overview', icon: Database },
    { id: 'tables', label: 'Tables', icon: Table2 },
    { id: 'sql', label: 'SQL Editor', icon: Terminal },
    { id: 'ai', label: 'AI Assistant', icon: Sparkles },
    { id: 'auth', label: 'Authentication', icon: KeyRound },
    { id: 'storage', label: 'Storage', icon: HardDrive },
    { id: 'api', label: 'API Overview', icon: ShieldCheck },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="max-w-6xl mx-auto space-y-6"
    >
      {/* Header & Scope Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Database Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage schemas, visual tables, SQL queries, AI migrations, authentication, storage, and
            REST APIs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Platform vs Project Database Scope Switcher */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#101525]/90 border border-[#8B5CF6]/25 shadow-sm">
            <Layers className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <select
              aria-label="Database scope"
              value={activeDb.id}
              onChange={(e) => onSelectDatabase(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none cursor-pointer"
            >
              <optgroup label="Platform Infrastructure" className="bg-[#101525] text-slate-300">
                {platformDbs.map((d) => (
                  <option key={d.id} value={d.id}>
                    Platform · {d.name} ({d.schemaName})
                  </option>
                ))}
              </optgroup>
              <optgroup label="User Project Databases" className="bg-[#101525] text-slate-300">
                {userProjectDbs.map((d) => (
                  <option key={d.id} value={d.id}>
                    Project · {d.name} ({d.schemaName})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setCreateDbModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#101525] border border-white/10 hover:border-[#8B5CF6]/45 text-xs font-medium text-slate-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>New Project DB</span>
          </button>

          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              connStatus.connected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                : 'bg-[#101525] border-white/10 text-slate-200 hover:border-[#8B5CF6]/40'
            }`}
          >
            <Plug className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {connStatus.connected
                ? `Supabase: Connected${connStatus.projectRef ? ` · ${connStatus.projectRef}` : ''}`
                : 'Supabase: Not Configured'}
            </span>
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101525]/85 border border-white/10 overflow-x-auto backdrop-blur-md">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="dbStudioTabPill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8B5CF6]/25 to-[#38BDF8]/15 border border-[#8B5CF6]/40"
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" aria-hidden="true" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-2xl card-glass-purple divide-y lg:divide-y-0 lg:divide-x divide-white/10 overflow-hidden">
            <div className="p-5">
              <div className="text-xs text-slate-400">Connection Status</div>
              <div className="font-display text-xl font-semibold text-white mt-2">
                {connStatus.connected ? 'Connected' : 'Not Configured'}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {connStatus.sqlConnected
                  ? `Supabase Postgres · ${connStatus.latencyMs ?? 0} ms`
                  : 'Optional during development · Configure later'}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs text-slate-400">Database Size</div>
              <div className="font-display text-2xl font-semibold text-white mt-2 tabular-nums">
                {connStatus.sqlConnected ? connStatus.databaseSizeLabel : 'Draft'}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {activeDb.scope === 'platform' ? 'Platform Infrastructure' : `Schema: ${activeDb.schemaName}`}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs text-slate-400">Table Count</div>
              <div className="font-display text-2xl font-semibold text-white mt-2 tabular-nums">
                {effectiveTables.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">{totalRows} total rows</div>
            </div>

            <div className="p-5">
              <div className="text-xs text-slate-400">Auth &amp; Storage</div>
              <div className="font-display text-2xl font-semibold text-white mt-2 tabular-nums">
                {authProviders.filter((p) => p.enabled).length} / {storageBuckets.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">Active providers / buckets</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Schema Summary */}
            <div className="lg:col-span-7 rounded-2xl card-glass-purple overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    {activeDb.name} · Tables
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {activeDb.scope === 'platform'
                      ? 'Core ProjectForge platform metadata tables'
                      : `Isolated schema "${activeDb.schemaName}" for user project`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('tables')}
                  className="text-xs font-medium text-[#38BDF8] hover:text-sky-300 transition-colors"
                >
                  Visual Table Editor
                </button>
              </div>
              {effectiveTables.length === 0 ? (
                <div className="p-6 text-xs text-slate-400 space-y-3">
                  <p>No tables defined in this project database yet.</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('tables')}
                      className="px-3 py-1.5 rounded-lg bg-[#080B14] border border-white/15 text-slate-200 hover:border-[#8B5CF6]/50 hover:text-white transition-colors"
                    >
                      Create Table Visually
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai')}
                      className="btn-purple-gradient px-3.5 py-1.5 rounded-lg text-white font-medium shadow-sm"
                    >
                      Generate Schema with AI
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {effectiveTables.map((t) => (
                    <div
                      key={t.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs hover:bg-white/[0.02] transition-colors"
                    >
                      <div>
                        <span className="font-mono text-slate-100">
                          {t.schema}.{t.name}
                        </span>
                        <span className="text-slate-500 ml-3">
                          {t.columns.length} columns · {t.rlsEnabled ? 'RLS enabled' : 'RLS off'}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-slate-400 font-mono tabular-nums">
                        <span>{t.rowCount} rows</span>
                        <span>{t.sizeLabel}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Database Activity */}
            <div className="lg:col-span-5 rounded-2xl card-glass-purple overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#8B5CF6]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-white">
                  Recent Database Activity
                </h2>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {activeDb.activityLog.slice(0, 7).map((act) => (
                  <div key={act.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono text-slate-200 truncate">{act.action}</div>
                      <div className="text-[11px] text-slate-500 truncate">{act.target}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-[11px] font-medium ${
                          act.status === 'Live'
                            ? 'text-emerald-400'
                            : act.status === 'Blocked'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {act.status}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">{act.timestamp}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VISUAL TABLE EDITOR */}
      {activeTab === 'tables' && (
        <VisualTableEditor
          schemaName={activeDb.schemaName}
          tables={effectiveTables}
          sqlConnected={connStatus.sqlConnected}
          onUpdateTables={handleUpdateTables}
          onRefreshLiveTables={refreshLiveTables}
          onOpenConnectModal={() => setConnectModalOpen(true)}
        />
      )}

      {/* SQL EDITOR */}
      {activeTab === 'sql' && (
        <SqlEditorPanel
          schemaName={activeDb.schemaName}
          tables={effectiveTables}
          sqlConnected={connStatus.sqlConnected}
          history={activeDb.queryHistory}
          onRecordQuery={handleRecordQuery}
          onOpenConnectModal={() => setConnectModalOpen(true)}
          onRefreshLiveTables={refreshLiveTables}
        />
      )}

      {/* AI DATABASE ASSISTANT */}
      {activeTab === 'ai' && (
        <AiDatabaseAssistantPanel
          scopeName={activeDb.name}
          schemaName={activeDb.schemaName}
          existingTables={effectiveTables}
          migrations={activeDb.migrations}
          sqlConnected={connStatus.sqlConnected}
          onStageDraftMigration={handleStageMigration}
          onMarkMigrationApplied={handleMarkMigrationApplied}
          onRejectMigration={handleRejectMigration}
          onRefreshLiveTables={refreshLiveTables}
          onOpenConnectModal={() => setConnectModalOpen(true)}
        />
      )}

      {/* AUTHENTICATION */}
      {activeTab === 'auth' && (
        <AuthManagementPanel
          supabaseConnected={connStatus.connected}
          providers={authProviders}
          passwordPolicy={passwordPolicy}
          fallbackUsers={dbUsers}
          activityLog={activeDb.activityLog}
          onToggleProvider={onToggleProvider}
          onUpdateProviderConfig={onUpdateProviderConfig}
          onUpdatePasswordPolicy={onUpdatePasswordPolicy}
          onOpenConnectModal={() => setConnectModalOpen(true)}
        />
      )}

      {/* STORAGE */}
      {activeTab === 'storage' && (
        <StorageManagementPanel
          supabaseConnected={connStatus.connected}
          fallbackBuckets={storageBuckets}
          onOpenConnectModal={() => setConnectModalOpen(true)}
        />
      )}

      {/* API OVERVIEW */}
      {activeTab === 'api' && (
        <ApiManagementPanel
          scopeName={activeDb.name}
          schemaName={activeDb.schemaName}
          tables={effectiveTables}
          projectRef={connStatus.projectRef}
        />
      )}

      <ConnectSupabaseModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        status={connStatus}
        providers={providers}
        activeScopeLabel={activeDb.name}
        onVerifyConnection={handleVerifyConnection}
      />

      <CreateDatabaseModal
        open={createDbModalOpen}
        projects={projects}
        onClose={() => setCreateDbModalOpen(false)}
        onCreateDatabase={onCreateDatabase}
      />
    </motion.div>
  );
}
