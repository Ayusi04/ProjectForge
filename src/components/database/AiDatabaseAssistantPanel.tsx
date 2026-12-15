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
      <div className="p-5 rounded-2xl card-glass-purple space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8257FF]" aria-hidden="true" />
              <span>AI Database Architect</span>
            </h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              Describe your application data model to generate normalized tables, foreign keys, RLS,
              and SQL migrations for <span className="font-mono text-[#DDD6FE]">{scopeName}</span>.
            </p>
          </div>
          {!sqlConnected && (
            <button
              type="button"
              onClick={onOpenConnectModal}
              className="text-xs text-[#42B9FF] hover:text-white underline underline-offset-2 transition-colors"
            >
              Supabase SQL: Not Configured · Setup Instructions
            </button>
          )}
        </div>

        <form onSubmit={handleGenerate} className="space-y-3">
          <div className="pf-animated-border p-[1px] rounded-xl">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., Create a database schema for an e-commerce application."
              className="w-full px-3.5 py-2.5 text-sm rounded-[11px] bg-[#080817] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {AI_SCHEMA_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPrompt(s)}
                  className="text-[11px] text-[#B6A8D9] hover:text-white px-2.5 py-1 rounded-lg bg-[#080817]/90 border border-white/10 hover:border-[#8257FF]/45 truncate max-w-xs transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-50 shrink-0"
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
          <div className="p-3 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Proposed Migration Review & Approval */}
      {proposal && (
        <div className="p-5 rounded-2xl card-glass-purple border-[#8257FF]/45 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-[#8257FF]">{proposal.migrationName}</div>
              <h3 className="font-display text-sm font-semibold text-white mt-0.5">
                Proposed Schema Changes ({proposal.tables?.length ?? 0} tables)
              </h3>
              <p className="text-xs text-[#B6A8D9] mt-1 leading-relaxed">{proposal.explanation}</p>
            </div>

            <button
              type="button"
              onClick={() => setProposal(null)}
              className="p-1.5 text-[#B6A8D9] hover:text-white rounded-lg hover:bg-white/5 transition-colors"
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
                  className="p-3.5 rounded-xl bg-[#080817]/85 border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium text-white inline-flex items-center gap-1.5">
                      <Table2 className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                      <span>
                        {t.schema}.{t.name}
                      </span>
                    </span>
                    <span className="text-[11px] text-[#42B9FF]">
                      {t.rlsEnabled ? 'RLS Enabled' : 'Public'}
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] font-mono">
                    {t.columns.map((c) => (
                      <div key={c.name} className="flex items-center justify-between text-[#B6A8D9]">
                        <span className="text-[#DDD6FE]">
                          {c.name}
                          {c.isPrimary ? ' [PK]' : ''}
                          {c.referencesTable ? ` -> ${c.referencesTable}.${c.referencesColumn || 'id'}` : ''}
                        </span>
                        <span className="text-[#42B9FF]/85">{c.type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {proposal.sqlMigration && (
            <div className="rounded-xl bg-[#080817] border border-white/10 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-white/10 bg-[#211638]/70 text-xs font-medium text-[#DDD6FE]">
                Generated SQL Migration
              </div>
              <pre className="p-3.5 text-xs font-mono text-[#DDD6FE] overflow-x-auto max-h-64">
                <code>{proposal.sqlMigration}</code>
              </pre>
            </div>
          )}

          {proposal.isDestructive && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] cursor-pointer">
              <input
                type="checkbox"
                checked={destructiveApproved}
                onChange={(e) => setDestructiveApproved(e.target.checked)}
                className="mt-0.5 accent-[#8257FF]"
              />
              <span>
                <strong className="text-white">Approval required:</strong> This migration contains destructive operations (
                <span className="font-mono text-[#C4B5FD]">{proposal.destructiveStatements?.join(', ')}</span>).
                Check to explicitly approve these changes.
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setProposal(null)}
              className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={Boolean(proposal.isDestructive && !destructiveApproved)}
              onClick={handleApproveDraft}
              className="px-3.5 py-2 text-xs font-medium text-white rounded-xl bg-[#211638] border border-white/15 hover:border-[#8257FF]/45 disabled:opacity-40 transition-colors"
            >
              Approve &amp; Stage in Draft Schema
            </button>
            {sqlConnected && (
              <button
                type="button"
                disabled={isApplying || Boolean(proposal.isDestructive && !destructiveApproved)}
                onClick={handleApproveAndExecuteLive}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isApplying ? 'Applying...' : 'Approve & Execute on Supabase'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Migration History */}
      <div className="rounded-2xl card-glass-purple overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
          <span className="text-sm font-medium text-white inline-flex items-center gap-2">
            <Database className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
            <span>Migration Queue &amp; History</span>
          </span>
          <span className="text-xs text-[#B6A8D9] tabular-nums">{migrations.length} migration(s)</span>
        </div>

        {migrations.length === 0 ? (
          <div className="p-6 text-xs text-[#B6A8D9]">
            No migrations generated for this database scope yet.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {migrations.map((m) => (
              <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-medium text-white">{m.name}</span>
                    <span
                      className={`text-[11px] font-medium ${
                        m.status === 'applied'
                          ? 'text-[#42B9FF]'
                          : m.status === 'rejected'
                            ? 'text-[#B6A8D9]/70'
                            : 'text-[#8257FF]'
                      }`}
                    >
                      {m.status === 'applied'
                        ? `Applied${m.appliedAt ? ` · ${m.appliedAt}` : ''}`
                        : m.status === 'rejected'
                          ? 'Rejected'
                          : 'Draft (Not applied to live DB)'}
                    </span>
                  </div>
                  <p className="text-xs text-[#B6A8D9]">{m.description}</p>
                </div>

                {m.status === 'draft' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRejectMigration(m.id)}
                      className="px-2.5 py-1 text-xs text-[#B6A8D9] hover:text-white rounded-lg border border-white/10 hover:bg-white/5 transition-colors"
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
                      className="px-3 py-1 text-xs font-medium text-white rounded-lg btn-purple-gradient disabled:opacity-40"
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
