import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Code2,
  Edit3,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Shield,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  addLiveTableColumn,
  createLiveTable,
  deleteLiveRow,
  dropLiveTable,
  insertLiveRow,
  previewTableDdl,
  renameLiveTable,
  updateLiveRow,
} from '../../services/databaseService';
import type { DatabaseColumn, DatabaseTable } from '../../types';
import { Modal } from '../ui/Modal';

interface VisualTableEditorProps {
  schemaName: string;
  tables: DatabaseTable[];
  sqlConnected: boolean;
  onUpdateTables: (updater: (prev: DatabaseTable[]) => DatabaseTable[], activityAction: string, target: string) => void;
  onRefreshLiveTables: () => Promise<void>;
  onOpenConnectModal: () => void;
}

const COLUMN_TYPES = [
  'uuid',
  'text',
  'varchar(255)',
  'integer',
  'bigint',
  'numeric',
  'boolean',
  'timestamptz',
  'jsonb',
];

export function VisualTableEditor({
  schemaName,
  tables,
  sqlConnected,
  onUpdateTables,
  onRefreshLiveTables,
  onOpenConnectModal,
}: VisualTableEditorProps) {
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id ?? '');
  const [viewMode, setViewMode] = useState<'records' | 'schema'>('schema');
  const [ddlPreview, setDdlPreview] = useState<string | null>(null);
  const [opError, setOpError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Create Table Modal
  const [createTableOpen, setCreateTableOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableRls, setNewTableRls] = useState(true);
  const [newTableCols, setNewTableCols] = useState<DatabaseColumn[]>([
    { name: 'id', type: 'uuid', nullable: false, isPrimary: true, defaultValue: 'gen_random_uuid()' },
    { name: 'created_at', type: 'timestamptz', nullable: false, defaultValue: 'now()' },
  ]);

  // Rename & Delete Table State
  const [renamingTable, setRenamingTable] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDropTable, setConfirmDropTable] = useState(false);

  // Add / Edit Column Modal
  const [colModalOpen, setColModalOpen] = useState(false);
  const [editingColIndex, setEditingColIndex] = useState<number | null>(null);
  const [colDraft, setColDraft] = useState<DatabaseColumn>({
    name: '',
    type: 'text',
    nullable: true,
    isPrimary: false,
    unique: false,
    defaultValue: '',
  });

  // Insert / Edit Row Modal
  const [rowModalOpen, setRowModalOpen] = useState(false);
  const [editingRowIdx, setEditingRowIdx] = useState<number | null>(null);
  const [rowValues, setRowValues] = useState<Record<string, string>>({});
  const [confirmDeleteRowIdx, setConfirmDeleteRowIdx] = useState<number | null>(null);

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? tables[0];

  const handleInspectDdl = async () => {
    if (!selectedTable) return;
    setOpError(null);
    const res = await previewTableDdl({
      schema: selectedTable.schema,
      tableName: selectedTable.name,
      columns: selectedTable.columns,
      rlsEnabled: selectedTable.rlsEnabled,
    });
    if (res.ok && res.data?.ddl) {
      setDdlPreview((prev) => (prev ? null : res.data!.ddl));
    } else {
      setOpError(res.error || 'Could not generate DDL preview.');
    }
  };

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newTableName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!cleanName || newTableCols.length === 0) return;

    setOpError(null);
    setIsBusy(true);
    try {
      if (sqlConnected) {
        const res = await createLiveTable({
          schema: schemaName,
          tableName: cleanName,
          columns: newTableCols,
          rlsEnabled: newTableRls,
        });
        if (!res.ok) {
          setOpError(res.error || 'Failed to create table in Supabase.');
          return;
        }
        await onRefreshLiveTables();
      } else {
        const created: DatabaseTable = {
          id: `tbl_${Date.now()}`,
          name: cleanName,
          schema: schemaName,
          rowCount: 0,
          sizeLabel: 'Draft (0 KB)',
          rlsEnabled: newTableRls,
          columns: newTableCols,
          rows: [],
        };
        onUpdateTables((prev) => [...prev, created], 'table.draft_created', `${schemaName}.${cleanName}`);
        setSelectedTableId(created.id);
      }

      setCreateTableOpen(false);
      setNewTableName('');
      setNewTableCols([
        { name: 'id', type: 'uuid', nullable: false, isPrimary: true, defaultValue: 'gen_random_uuid()' },
        { name: 'created_at', type: 'timestamptz', nullable: false, defaultValue: 'now()' },
      ]);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRenameTable = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTable || !renameValue.trim()) return;
    const cleanNew = renameValue.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!cleanNew || cleanNew === selectedTable.name) {
      setRenamingTable(false);
      return;
    }

    setOpError(null);
    setIsBusy(true);
    try {
      if (sqlConnected) {
        const res = await renameLiveTable(selectedTable.schema, selectedTable.name, cleanNew);
        if (!res.ok) {
          setOpError(res.error || 'Failed to rename table.');
          return;
        }
        await onRefreshLiveTables();
      } else {
        onUpdateTables(
          (prev) =>
            prev.map((t) => (t.id === selectedTable.id ? { ...t, name: cleanNew } : t)),
          'table.draft_renamed',
          `${selectedTable.schema}.${cleanNew}`
        );
      }
      setRenamingTable(false);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDropTable = async () => {
    if (!selectedTable) return;
    setOpError(null);
    setIsBusy(true);
    try {
      if (sqlConnected) {
        const res = await dropLiveTable(selectedTable.schema, selectedTable.name, true);
        if (!res.ok) {
          setOpError(res.error || 'Failed to drop table.');
          return;
        }
        await onRefreshLiveTables();
      } else {
        onUpdateTables(
          (prev) => prev.filter((t) => t.id !== selectedTable.id),
          'table.draft_deleted',
          `${selectedTable.schema}.${selectedTable.name}`
        );
      }
      setConfirmDropTable(false);
    } finally {
      setIsBusy(false);
    }
  };

  const openAddColumnModal = () => {
    setEditingColIndex(null);
    setColDraft({
      name: '',
      type: 'text',
      nullable: true,
      isPrimary: false,
      unique: false,
      defaultValue: '',
      referencesTable: '',
      referencesColumn: '',
      onDelete: 'CASCADE',
    });
    setColModalOpen(true);
  };

  const openEditColumnModal = (idx: number, col: DatabaseColumn) => {
    setEditingColIndex(idx);
    setColDraft({ ...col });
    setColModalOpen(true);
  };

  const handleSaveColumn = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTable || !colDraft.name.trim()) return;
    const cleanCol: DatabaseColumn = {
      ...colDraft,
      name: colDraft.name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      defaultValue: colDraft.defaultValue?.trim() || undefined,
      referencesTable: colDraft.referencesTable?.trim() || undefined,
      referencesColumn: colDraft.referencesColumn?.trim() || undefined,
    };

    setOpError(null);
    setIsBusy(true);
    try {
      if (editingColIndex === null && sqlConnected) {
        const res = await addLiveTableColumn(selectedTable.schema, selectedTable.name, cleanCol);
        if (!res.ok) {
          setOpError(res.error || 'Failed to add column on Supabase.');
          return;
        }
        await onRefreshLiveTables();
      } else {
        onUpdateTables(
          (prev) =>
            prev.map((t) => {
              if (t.id !== selectedTable.id) return t;
              const nextCols =
                editingColIndex === null
                  ? [...t.columns, cleanCol]
                  : t.columns.map((c, i) => (i === editingColIndex ? cleanCol : c));
              return { ...t, columns: nextCols };
            }),
          editingColIndex === null ? 'column.added' : 'column.updated',
          `${selectedTable.name}.${cleanCol.name}`
        );
      }
      setColModalOpen(false);
    } finally {
      setIsBusy(false);
    }
  };

  const openInsertRowModal = () => {
    if (!selectedTable) return;
    if (!sqlConnected) {
      setOpError(
        'Supabase is not configured. Add SUPABASE_DB_URL in Settings > Secrets to insert live records.'
      );
      return;
    }
    const initial: Record<string, string> = {};
    for (const col of selectedTable.columns) {
      initial[col.name] = '';
    }
    setEditingRowIdx(null);
    setRowValues(initial);
    setRowModalOpen(true);
  };

  const openEditRowModal = (idx: number, row: Record<string, string | number | boolean | null>) => {
    if (!selectedTable) return;
    if (!sqlConnected) {
      setOpError(
        'Supabase is not configured. Add SUPABASE_DB_URL in Settings > Secrets to edit live records.'
      );
      return;
    }
    const initial: Record<string, string> = {};
    for (const col of selectedTable.columns) {
      const val = row[col.name];
      initial[col.name] = val === null || val === undefined ? '' : String(val);
    }
    setEditingRowIdx(idx);
    setRowValues(initial);
    setRowModalOpen(true);
  };

  const handleSaveRow = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTable) return;
    if (!sqlConnected) {
      setOpError('Connect Supabase (SUPABASE_DB_URL) to insert or update live table records.');
      setRowModalOpen(false);
      return;
    }

    const payload: Record<string, string | number | boolean | null> = {};
    for (const col of selectedTable.columns) {
      const raw = rowValues[col.name] ?? '';
      if (raw.trim() === '') continue;
      if (col.type.includes('int') || col.type === 'numeric') {
        payload[col.name] = Number(raw);
      } else if (col.type === 'boolean') {
        payload[col.name] = raw.toLowerCase() === 'true';
      } else {
        payload[col.name] = raw;
      }
    }

    setIsBusy(true);
    setOpError(null);
    try {
      const pkCol = selectedTable.columns.find((c) => c.isPrimary)?.name || selectedTable.columns[0]?.name || 'id';
      if (editingRowIdx === null) {
        const res = await insertLiveRow(selectedTable.schema, selectedTable.name, payload);
        if (!res.ok) {
          setOpError(res.error || 'Failed to insert row.');
          return;
        }
      } else {
        const pkVal = selectedTable.rows[editingRowIdx]?.[pkCol];
        if (pkVal === null || pkVal === undefined) {
          setOpError(`Primary key "${pkCol}" missing on row.`);
          return;
        }
        const res = await updateLiveRow(
          selectedTable.schema,
          selectedTable.name,
          pkCol,
          String(pkVal),
          payload
        );
        if (!res.ok) {
          setOpError(res.error || 'Failed to update row.');
          return;
        }
      }
      await onRefreshLiveTables();
      setRowModalOpen(false);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteRow = async (idx: number) => {
    if (!selectedTable) return;
    if (!sqlConnected) {
      setOpError('Connect Supabase (SUPABASE_DB_URL) to delete live records.');
      setConfirmDeleteRowIdx(null);
      return;
    }
    const pkCol = selectedTable.columns.find((c) => c.isPrimary)?.name || selectedTable.columns[0]?.name || 'id';
    const pkVal = selectedTable.rows[idx]?.[pkCol];
    if (pkVal === null || pkVal === undefined) return;

    setIsBusy(true);
    setOpError(null);
    try {
      const res = await deleteLiveRow(selectedTable.schema, selectedTable.name, pkCol, String(pkVal), true);
      if (!res.ok) {
        setOpError(res.error || 'Failed to delete row.');
        return;
      }
      await onRefreshLiveTables();
      setConfirmDeleteRowIdx(null);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {opError && (
        <div className="p-3 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0" aria-hidden="true" />
            <span>{opError}</span>
          </span>
          {!sqlConnected && (
            <button
              type="button"
              onClick={onOpenConnectModal}
              className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-[#C4B5FD]/40 text-[#DDD6FE] hover:bg-[#8257FF]/20 shrink-0 transition-colors"
            >
              Setup Instructions
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Table List */}
        <div className="lg:col-span-3 rounded-2xl card-glass-purple p-3 space-y-2 self-start">
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#B6A8D9]">Tables ({tables.length})</span>
            <div className="flex items-center gap-1">
              {sqlConnected && (
                <button
                  type="button"
                  onClick={onRefreshLiveTables}
                  title="Refresh live tables"
                  aria-label="Refresh live tables"
                  className="p-1 text-[#B6A8D9] hover:text-white rounded-lg hover:bg-white/5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateTableOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#DDD6FE] bg-[#080817] border border-white/10 hover:border-[#8257FF]/45 rounded-lg transition-colors"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
          </div>

          {tables.length === 0 ? (
            <div className="p-3 text-xs text-[#B6A8D9]">
              No tables in this schema yet. Click New Table or use the AI Assistant.
            </div>
          ) : (
            <div className="space-y-1">
              {tables.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedTableId(t.id);
                    setDdlPreview(null);
                    setRenamingTable(false);
                    setConfirmDropTable(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs rounded-xl transition-all ${
                    selectedTable?.id === t.id
                      ? 'bg-[#8257FF]/20 border border-[#8257FF]/45 text-white'
                      : 'border border-transparent text-[#B6A8D9] hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span className="font-mono truncate">
                    {t.schema}.{t.name}
                  </span>
                  <span className="text-[11px] text-[#B6A8D9]/75 tabular-nums">{t.columns.length}c</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main Editor */}
        <div className="lg:col-span-9 min-w-0 space-y-4">
          {!selectedTable ? (
            <div className="p-10 rounded-2xl card-glass-purple text-center space-y-3">
              <Table2 className="w-7 h-7 text-[#B6A8D9]/75 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-white">Select or create a table</p>
              <p className="text-xs text-[#B6A8D9] max-w-md mx-auto">
                Design columns, primary keys, foreign keys, unique constraints, and RLS policies
                visually, or generate tables via natural language in the AI Assistant.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl card-glass-purple overflow-hidden">
              {/* Table Toolbar */}
              <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  {renamingTable ? (
                    <form onSubmit={handleRenameTable} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        className="px-2.5 py-1 text-xs font-mono rounded-lg bg-[#080817] border border-[#8257FF] text-white"
                      />
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="px-2.5 py-1 text-xs btn-purple-gradient text-white rounded-lg"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingTable(false)}
                        className="px-2 py-1 text-xs text-[#B6A8D9] hover:text-white"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-medium text-white">
                        {selectedTable.schema}.{selectedTable.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRenameValue(selectedTable.name);
                          setRenamingTable(true);
                        }}
                        aria-label="Rename table"
                        title="Rename table"
                        className="p-1 text-[#B6A8D9] hover:text-white rounded-lg hover:bg-white/5 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <span className="inline-flex items-center gap-1 text-[11px] text-[#B6A8D9]">
                    <Shield className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
                    <span>{selectedTable.rlsEnabled ? 'RLS Enabled' : 'RLS Off'}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center p-0.5 rounded-xl bg-[#080817] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setViewMode('schema')}
                      className={`px-2.5 py-1 text-xs rounded-lg transition-colors ${
                        viewMode === 'schema'
                          ? 'bg-[#8257FF]/25 text-white border border-[#8257FF]/45'
                          : 'text-[#B6A8D9] hover:text-white'
                      }`}
                    >
                      Columns ({selectedTable.columns.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('records')}
                      className={`px-2.5 py-1 text-xs rounded-lg transition-colors ${
                        viewMode === 'records'
                          ? 'bg-[#8257FF]/25 text-white border border-[#8257FF]/45'
                          : 'text-[#B6A8D9] hover:text-white'
                      }`}
                    >
                      Records ({selectedTable.rows.length})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleInspectDdl}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#DDD6FE] bg-[#080817] border border-white/10 hover:border-[#8257FF]/45 rounded-xl transition-colors"
                  >
                    <Code2 className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                    <span>DDL</span>
                  </button>

                  {viewMode === 'schema' ? (
                    <button
                      type="button"
                      onClick={openAddColumnModal}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white rounded-xl btn-purple-gradient"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Column</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={openInsertRowModal}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white rounded-xl btn-purple-gradient"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Insert Record</span>
                    </button>
                  )}

                  {confirmDropTable ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleDropTable}
                        className="px-2.5 py-1.5 text-xs font-medium bg-[#8257FF] hover:bg-[#936DFF] text-white rounded-xl transition-colors"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDropTable(false)}
                        className="px-2 py-1.5 text-xs text-[#B6A8D9] hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDropTable(true)}
                      aria-label="Delete table"
                      title="Delete table"
                      className="p-1.5 text-[#B6A8D9] hover:text-[#C4B5FD] rounded-xl border border-white/10 hover:border-[#C4B5FD]/40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {ddlPreview && (
                <div className="p-4 border-b border-white/10 bg-[#080817]">
                  <div className="text-[11px] font-medium text-[#B6A8D9] mb-2">
                    Generated PostgreSQL DDL
                  </div>
                  <pre className="text-xs font-mono text-[#DDD6FE] overflow-x-auto">
                    <code>{ddlPreview}</code>
                  </pre>
                </div>
              )}

              {/* COLUMNS & CONSTRAINTS VIEW */}
              {viewMode === 'schema' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#080817]/75 text-[#B6A8D9] border-b border-white/10">
                      <tr>
                        <th className="px-4 py-3 font-medium">Column</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium">Constraints</th>
                        <th className="px-4 py-3 font-medium">Default</th>
                        <th className="px-4 py-3 font-medium">Foreign Key</th>
                        <th className="px-4 py-3 font-medium text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {selectedTable.columns.map((col, idx) => (
                        <tr key={col.name} className="hover:bg-white/[0.02] transition-colors">
                          <td className="px-4 py-3 font-mono text-white font-medium">
                            {col.name}
                          </td>
                          <td className="px-4 py-3 font-mono text-[#42B9FF]">{col.type}</td>
                          <td className="px-4 py-3 text-[#DDD6FE] space-x-2">
                            {col.isPrimary && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#C4B5FD] font-mono">
                                <KeyRound className="w-3 h-3" aria-hidden="true" />
                                PK
                              </span>
                            )}
                            {col.unique && (
                              <span className="text-[11px] text-[#8257FF] font-mono">UNIQUE</span>
                            )}
                            <span className="text-[11px] text-[#B6A8D9]/75">
                              {col.nullable ? 'NULLABLE' : 'NOT NULL'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[#B6A8D9]">
                            {col.defaultValue || '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-[#B6A8D9]">
                            {col.referencesTable ? (
                              <span className="inline-flex items-center gap-1 text-[#42B9FF]">
                                <Link2 className="w-3 h-3" aria-hidden="true" />
                                {col.referencesTable}.{col.referencesColumn || 'id'}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openEditColumnModal(idx, col)}
                              className="text-xs text-[#B6A8D9] hover:text-white px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#8257FF]/45 transition-colors"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* RECORDS VIEW */
                <div>
                  {!sqlConnected && (
                    <div className="px-5 py-2.5 border-b border-white/10 bg-[#080817]/75 flex flex-wrap items-center justify-between gap-2 text-xs text-[#B6A8D9]">
                      <span>
                        <strong className="text-white font-medium">Supabase: Not Configured.</strong>{' '}
                        Showing sample preview rows; live record mutations require{' '}
                        <span className="font-mono text-[#42B9FF]">SUPABASE_DB_URL</span>.
                      </span>
                      <button
                        type="button"
                        onClick={onOpenConnectModal}
                        className="text-[#42B9FF] hover:text-white font-medium transition-colors"
                      >
                        Setup Instructions
                      </button>
                    </div>
                  )}

                  {selectedTable.rows.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#B6A8D9]">
                      No records in this table yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#080817]/75 text-[#B6A8D9] border-b border-white/10">
                          <tr>
                            {selectedTable.columns.map((col) => (
                              <th
                                key={col.name}
                                className="px-4 py-3 font-mono font-medium whitespace-nowrap"
                              >
                                {col.name}
                              </th>
                            ))}
                            <th className="px-4 py-3 text-right font-medium">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {selectedTable.rows.map((row, idx) => (
                            <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                              {selectedTable.columns.map((col) => (
                                <td
                                  key={col.name}
                                  className="px-4 py-3 font-mono text-[#DDD6FE] whitespace-nowrap max-w-[220px] truncate"
                                >
                                  {row[col.name] === null || row[col.name] === undefined
                                    ? 'null'
                                    : String(row[col.name])}
                                </td>
                              ))}
                              <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  onClick={() => openEditRowModal(idx, row)}
                                  className="text-xs text-[#B6A8D9] hover:text-white"
                                >
                                  Edit
                                </button>
                                {confirmDeleteRowIdx === idx ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRow(idx)}
                                    className="text-xs text-[#C4B5FD] hover:text-white font-medium"
                                  >
                                    Confirm
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRowIdx(idx)}
                                    className="text-xs text-[#B6A8D9]/75 hover:text-[#C4B5FD]"
                                  >
                                    Delete
                                  </button>
                                )}
                              </td>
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
        </div>
      </div>

      {/* Create Table Modal */}
      <Modal
        open={createTableOpen}
        onClose={() => setCreateTableOpen(false)}
        title="Create Database Table"
        subtitle={
          sqlConnected
            ? `Creates a live table inside schema "${schemaName}" on Supabase.`
            : `Adds a table to your "${schemaName}" draft schema (connect Supabase to execute live).`
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateTable} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-tbl-name" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
                Table Name
              </label>
              <input
                id="new-tbl-name"
                type="text"
                required
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder="e.g., orders"
                className="w-full px-3 py-2 text-sm font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#DDD6FE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newTableRls}
                  onChange={(e) => setNewTableRls(e.target.checked)}
                  className="accent-[#8257FF]"
                />
                <span>Enable Row Level Security (RLS)</span>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#DDD6FE]">Initial Columns</span>
              <button
                type="button"
                onClick={() =>
                  setNewTableCols((prev) => [
                    ...prev,
                    { name: `col_${prev.length + 1}`, type: 'text', nullable: true },
                  ])
                }
                className="text-[#42B9FF] hover:text-white font-medium transition-colors"
              >
                + Add Column
              </button>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {newTableCols.map((col, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={col.name}
                    onChange={(e) =>
                      setNewTableCols((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                      )
                    }
                    placeholder="column_name"
                    className="col-span-4 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#080817] border border-white/10 text-white"
                  />
                  <select
                    value={col.type}
                    onChange={(e) =>
                      setNewTableCols((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, type: e.target.value } : c))
                      )
                    }
                    className="col-span-3 px-2 py-1.5 text-xs font-mono rounded-lg bg-[#080817] border border-white/10 text-[#DDD6FE]"
                  >
                    {COLUMN_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <label className="col-span-2 inline-flex items-center gap-1 text-[11px] text-[#B6A8D9]">
                    <input
                      type="checkbox"
                      checked={Boolean(col.isPrimary)}
                      onChange={(e) =>
                        setNewTableCols((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, isPrimary: e.target.checked } : c
                          )
                        )
                      }
                      className="accent-[#8257FF]"
                    />
                    PK
                  </label>
                  <label className="col-span-2 inline-flex items-center gap-1 text-[11px] text-[#B6A8D9]">
                    <input
                      type="checkbox"
                      checked={!col.nullable}
                      onChange={(e) =>
                        setNewTableCols((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, nullable: !e.target.checked } : c
                          )
                        )
                      }
                      className="accent-[#8257FF]"
                    />
                    Req
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewTableCols((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-[#B6A8D9]/75 hover:text-[#C4B5FD]"
                    aria-label="Remove column"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateTableOpen(false)}
              className="px-4 py-2 text-xs text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
            >
              {isBusy ? 'Creating...' : 'Create Table'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Column Modal */}
      <Modal
        open={colModalOpen}
        onClose={() => setColModalOpen(false)}
        title={editingColIndex === null ? 'Add Column' : 'Edit Column'}
        subtitle={`Table: ${selectedTable?.schema}.${selectedTable?.name}`}
      >
        <form onSubmit={handleSaveColumn} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">Column Name</label>
              <input
                type="text"
                required
                value={colDraft.name}
                onChange={(e) => setColDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., total_cents"
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">Data Type</label>
              <select
                value={colDraft.type}
                onChange={(e) => setColDraft((p) => ({ ...p, type: e.target.value }))}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
              >
                {COLUMN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">Default Value</label>
            <input
              type="text"
              value={colDraft.defaultValue ?? ''}
              onChange={(e) => setColDraft((p) => ({ ...p, defaultValue: e.target.value }))}
              placeholder="e.g., now(), gen_random_uuid(), 0, 'pending'"
              className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-[#DDD6FE]">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(colDraft.isPrimary)}
                onChange={(e) => setColDraft((p) => ({ ...p, isPrimary: e.target.checked }))}
                className="accent-[#8257FF]"
              />
              Primary Key
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(colDraft.unique)}
                onChange={(e) => setColDraft((p) => ({ ...p, unique: e.target.checked }))}
                className="accent-[#8257FF]"
              />
              Unique
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={!colDraft.nullable}
                onChange={(e) => setColDraft((p) => ({ ...p, nullable: !e.target.checked }))}
                className="accent-[#8257FF]"
              />
              NOT NULL
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/10">
            <div>
              <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
                Foreign Key Table (optional)
              </label>
              <select
                value={colDraft.referencesTable ?? ''}
                onChange={(e) =>
                  setColDraft((p) => ({
                    ...p,
                    referencesTable: e.target.value,
                    referencesColumn: e.target.value ? p.referencesColumn || 'id' : '',
                  }))
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
              >
                <option value="">None</option>
                {tables
                  .filter((t) => t.id !== selectedTable?.id)
                  .map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
                Referenced Column
              </label>
              <input
                type="text"
                value={colDraft.referencesColumn ?? ''}
                onChange={(e) => setColDraft((p) => ({ ...p, referencesColumn: e.target.value }))}
                placeholder="id"
                disabled={!colDraft.referencesTable}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/10 text-white disabled:opacity-40 focus:outline-none focus:border-[#8257FF]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setColModalOpen(false)}
              className="px-4 py-2 text-xs text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
            >
              {isBusy ? 'Saving...' : 'Save Column'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Insert / Edit Row Modal */}
      <Modal
        open={rowModalOpen}
        onClose={() => setRowModalOpen(false)}
        title={editingRowIdx === null ? 'Insert Record' : 'Update Record'}
        subtitle={`Table: ${selectedTable?.schema}.${selectedTable?.name}`}
      >
        <form onSubmit={handleSaveRow} className="space-y-3">
          {selectedTable?.columns.map((col) => (
            <div key={col.name}>
              <label className="block text-xs font-mono text-[#DDD6FE] mb-1">
                {col.name} <span className="text-[#B6A8D9]/75">({col.type})</span>
              </label>
              <input
                type="text"
                value={rowValues[col.name] ?? ''}
                onChange={(e) =>
                  setRowValues((prev) => ({ ...prev, [col.name]: e.target.value }))
                }
                placeholder={col.defaultValue ? `Default: ${col.defaultValue}` : 'Enter value...'}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>
          ))}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRowModalOpen(false)}
              className="px-4 py-2 text-xs text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
            >
              {isBusy ? 'Saving...' : editingRowIdx === null ? 'Insert Row' : 'Update Row'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
