import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  Loader2,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  applyLiveDatabaseMigration,
  generateAiSchemaMigration,
  type AiGeneratedSchemaProposal,
} from '../../services/migrationService';
import type { DatabaseMigration, DatabaseTable } from '../../types';

interface AiDatabaseAssistantPanelProps {
  scopeName: string;
  schemaName: string;
  existingTables: DatabaseTable[];
  migrations: DatabaseMigration[];
  sqlConnected: boolean;
  onStageDraftMigration: (migration: DatabaseMigration, generatedTables: DatabaseTable[]) => void;
  onMarkMigrationApplied: (migrationId: string) => void;
  onRejectMigration: (migrationId: string) => void;
  onRefreshLiveTables: () => Promise<void>;
  onOpenConnectModal: () => void;
}

const AI_SCHEMA_SUGGESTIONS = [
  'Create a database schema for an e-commerce application with customers, products, orders, and order_items.',
  'Design a SaaS billing schema with workspaces, subscriptions, invoices, and webhook_events.',
  'Create a multi-tenant project management schema with teams, tasks, comments, and activity_logs.',
];

export function AiDatabaseAssistantPanel({
  scopeName,
  schemaName,
  existingTables,
  migrations,
  sqlConnected,
  onStageDraftMigration,
  onMarkMigrationApplied,
  onRejectMigration,
  onRefreshLiveTables,
  onOpenConnectModal,
}: AiDatabaseAssistantPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<AiGeneratedSchemaProposal | null>(null);
  const [destructiveApproved, setDestructiveApproved] = useState(false);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setError(null);
    setProposal(null);
    setDestructiveApproved(false);

    try {
      const res = await generateAiSchemaMigration({
        prompt: prompt.trim(),
        targetSchema: schemaName,
        scopeName,
        existingTables,
      });
      if (!res.ok) {
        setError(res.error || 'Failed to generate schema.');
      } else {
        setProposal(res);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const buildTablesFromProposal = (prop: AiGeneratedSchemaProposal): DatabaseTable[] => {
    return (prop.tables ?? []).map((t, idx) => ({
      id: `tbl_ai_${Date.now()}_${idx}`,
      name: t.name,
      schema: t.schema || schemaName,
      rowCount: 0,
      sizeLabel: 'Draft (0 KB)',
      rlsEnabled: t.rlsEnabled ?? true,
      columns: t.columns,
      rows: [],
    }));
  };

  const handleApproveDraft = () => {
    if (!proposal || !proposal.sqlMigration) return;
    if (proposal.isDestructive && !destructiveApproved) return;

    const mig: DatabaseMigration = {
      id: `mig_${Date.now()}`,
      name: proposal.migrationName || 'ai_schema_migration',
      description: proposal.explanation || 'AI-generated database migration',
      sql: proposal.sqlMigration,
      status: 'draft',
      isDestructive: Boolean(proposal.isDestructive),
      destructiveStatements: proposal.destructiveStatements ?? [],
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      generatedBy: 'ai',
    };

    onStageDraftMigration(mig, buildTablesFromProposal(proposal));
    setProposal(null);
    setPrompt('');
  };

  const handleApproveAndExecuteLive = async () => {
    if (!proposal || !proposal.sqlMigration) return;
    if (proposal.isDestructive && !destructiveApproved) return;

    setIsApplying(true);
    setError(null);
    try {
      const res = await applyLiveDatabaseMigration({
        name: proposal.migrationName || 'ai_schema_migration',
        sql: proposal.sqlMigration,
        approvedDestructive: destructiveApproved,
      });
      if (!res.ok) {
        setError(res.error || 'Failed to apply migration on Supabase.');
        return;
      }

      const mig: DatabaseMigration = {
        id: `mig_${Date.now()}`,
        name: proposal.migrationName || 'ai_schema_migration',
        description: proposal.explanation || 'AI-generated database migration',
        sql: proposal.sqlMigration,
        status: 'applied',
        isDestructive: Boolean(proposal.isDestructive),
        destructiveStatements: proposal.destructiveStatements ?? [],
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        generatedBy: 'ai',
      };
      onStageDraftMigration(mig, buildTablesFromProposal(proposal));
      setProposal(null);
      setPrompt('');
      await onRefreshLiveTables();
    } finally {
      setIsApplying(false);
    }
  };

  const handleApplySavedMigration = async (mig: DatabaseMigration) => {
    setError(null);
    setIsApplying(true);
    try {
      const res = await applyLiveDatabaseMigration({
        name: mig.name,
        sql: mig.sql,
        approvedDestructive: mig.isDestructive,
      });
      if (!res.ok) {
        setError(res.error || 'Failed to execute migration.');
        return;
      }
      onMarkMigrationApplied(mig.id);
      await onRefreshLiveTables();
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Prompt Box */}
      <div className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" aria-hidden="true" />
              <span>AI Database Architect</span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Describe your application data model to generate normalized tables, foreign keys, RLS,
              and SQL migrations for <span className="font-mono text-zinc-200">{scopeName}</span>.
            </p>
          </div>
          {!sqlConnected && (
            <button
              type="button"
              onClick={onOpenConnectModal}
              className="text-xs text-blue-300 hover:text-blue-200 underline underline-offset-2"
            >
              Supabase SQL: Not Configured · Setup Instructions
            </button>
          )}
        </div>

        <form onSubmit={handleGenerate} className="space-y-3">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Create a database schema for an e-commerce application."
            className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {AI_SCHEMA_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPrompt(s)}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 px-2.5 py-1 rounded bg-[#09090B] border border-zinc-800 truncate max-w-xs"
                >
                  {s}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-50 shrink-0"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isGenerating ? 'Designing Schema...' : 'Generate Schema & SQL'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Proposed Migration Review & Approval */}
      {proposal && (
        <div className="p-5 rounded-xl bg-[#111114] border border-violet-500/40 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-violet-300">{proposal.migrationName}</div>
              <h3 className="font-display text-sm font-semibold text-zinc-100 mt-0.5">
                Proposed Schema Changes ({proposal.tables?.length ?? 0} tables)
              </h3>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{proposal.explanation}</p>
            </div>

            <button
              type="button"
              onClick={() => setProposal(null)}
              className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded"
              aria-label="Discard proposal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {proposal.tables && proposal.tables.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {proposal.tables.map((t) => (
                <div
                  key={`${t.schema}.${t.name}`}
                  className="p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium text-zinc-100 inline-flex items-center gap-1.5">
                      <Table2 className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                      <span>
                        {t.schema}.{t.name}
                      </span>
                    </span>
                    <span className="text-[11px] text-emerald-400">
                      {t.rlsEnabled ? 'RLS Enabled' : 'Public'}
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] font-mono">
                    {t.columns.map((c) => (
                      <div key={c.name} className="flex items-center justify-between text-zinc-400">
                        <span className="text-zinc-200">
                          {c.name}
                          {c.isPrimary ? ' [PK]' : ''}
                          {c.referencesTable ? ` -> ${c.referencesTable}.${c.referencesColumn || 'id'}` : ''}
                        </span>
                        <span>{c.type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {proposal.sqlMigration && (
            <div className="rounded-lg bg-[#09090B] border border-zinc-800/80 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-zinc-800/80 text-xs font-medium text-zinc-300">
                Generated SQL Migration
              </div>
              <pre className="p-3.5 text-xs font-mono text-zinc-300 overflow-x-auto max-h-64">
                <code>{proposal.sqlMigration}</code>
              </pre>
            </div>
          )}

          {proposal.isDestructive && (
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 cursor-pointer">
              <input
                type="checkbox"
                checked={destructiveApproved}
                onChange={(e) => setDestructiveApproved(e.target.checked)}
                className="mt-0.5 accent-rose-500"
              />
              <span>
                <strong>Approval required:</strong> This migration contains destructive operations (
                <span className="font-mono">{proposal.destructiveStatements?.join(', ')}</span>).
                Check to explicitly approve these changes.
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setProposal(null)}
              className="px-3.5 py-2 text-xs font-medium text-zinc-300 rounded-lg border border-zinc-800 hover:bg-zinc-900"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={Boolean(proposal.isDestructive && !destructiveApproved)}
              onClick={handleApproveDraft}
              className="px-3.5 py-2 text-xs font-medium text-zinc-100 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40"
            >
              Approve &amp; Stage in Draft Schema
            </button>
            {sqlConnected && (
              <button
                type="button"
                disabled={isApplying || Boolean(proposal.isDestructive && !destructiveApproved)}
                onClick={handleApproveAndExecuteLive}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isApplying ? 'Applying...' : 'Approve & Execute on Supabase'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Migration History */}
      <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800/80 flex items-center justify-between">
          <span className="text-sm font-medium text-zinc-100 inline-flex items-center gap-2">
            <Database className="w-4 h-4 text-zinc-400" aria-hidden="true" />
            <span>Migration Queue &amp; History</span>
          </span>
          <span className="text-xs text-zinc-500">{migrations.length} migration(s)</span>
        </div>

        {migrations.length === 0 ? (
          <div className="p-6 text-xs text-zinc-500">
            No migrations generated for this database scope yet.
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {migrations.map((m) => (
              <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-medium text-zinc-100">{m.name}</span>
                    <span
                      className={`text-[11px] font-medium ${
                        m.status === 'applied'
                          ? 'text-emerald-400'
                          : m.status === 'rejected'
                            ? 'text-zinc-500'
                            : 'text-violet-400'
                      }`}
                    >
                      {m.status === 'applied'
                        ? `Applied${m.appliedAt ? ` · ${m.appliedAt}` : ''}`
                        : m.status === 'rejected'
                          ? 'Rejected'
                          : 'Draft (Not applied to live DB)'}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">{m.description}</p>
                </div>

                {m.status === 'draft' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRejectMigration(m.id)}
                      className="px-2.5 py-1 text-xs text-zinc-400 hover:text-zinc-200 rounded border border-zinc-800"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={!sqlConnected || isApplying}
                      title={
                        sqlConnected
                          ? 'Execute migration transaction on Supabase'
                          : 'Connect Supabase (SUPABASE_DB_URL) to apply live'
                      }
                      onClick={() => handleApplySavedMigration(m)}
                      className="px-3 py-1 text-xs font-medium text-white rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40"
                    >
                      Execute Live
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
