import { useState } from 'react';
import Editor, { type BeforeMount } from '@monaco-editor/react';
import { AlertTriangle, Clock, Loader2, Play, Sparkles } from 'lucide-react';
import { executeSqlStatement, formatSqlStatement } from '../../services/sqlService';
import type { DatabaseTable, SqlQueryHistoryItem } from '../../types';

interface SqlEditorPanelProps {
  schemaName: string;
  tables: DatabaseTable[];
  sqlConnected: boolean;
  history: SqlQueryHistoryItem[];
  onRecordQuery: (item: SqlQueryHistoryItem) => void;
  onOpenConnectModal: () => void;
  onRefreshLiveTables: () => Promise<void>;
}

export function SqlEditorPanel({
  schemaName,
  tables,
  sqlConnected,
  history,
  onRecordQuery,
  onOpenConnectModal,
  onRefreshLiveTables,
}: SqlEditorPanelProps) {
  const defaultQuery = tables[0]
    ? `SELECT * FROM ${tables[0].schema}.${tables[0].name} LIMIT 25;`
    : `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = '${schemaName}';`;

  const [sqlText, setSqlText] = useState(defaultQuery);
  const [isRunning, setIsRunning] = useState(false);
  const [isFormatting, setIsFormatting] = useState(false);
  const [pendingDestructive, setPendingDestructive] = useState<string[] | null>(null);
  const [result, setResult] = useState<{
    ok: boolean;
    columns: string[];
    rows: Record<string, string | number | boolean | null>[];
    rowCount: number;
    durationMs: number;
    message: string;
    code?: string;
  } | null>(null);

  const handleBeforeMount: BeforeMount = (monaco) => {
    monaco.editor.defineTheme('projectforge-midnight', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#080817',
        'editor.lineHighlightBackground': '#211638',
        'editorCursor.foreground': '#8257FF',
        'editor.selectionBackground': '#8257FF38',
        'editorLineNumber.foreground': '#6A5B8E',
        'editorLineNumber.activeForeground': '#42B9FF',
      },
    });
  };

  const runQuery = async (approvedDestructive = false) => {
    if (!sqlText.trim()) return;
    setIsRunning(true);
    setPendingDestructive(null);

    try {
      const res = await executeSqlStatement(sqlText, approvedDestructive);

      if (!res.ok && res.code === 'DESTRUCTIVE_APPROVAL_REQUIRED') {
        setPendingDestructive(res.destructiveStatements ?? ['DESTRUCTIVE SQL']);
        return;
      }

      if (!res.ok) {
        const notConnected = res.code === 'SUPABASE_NOT_CONFIGURED';
        setResult({
          ok: false,
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: res.durationMs,
          message: res.error || 'SQL execution failed.',
          code: res.code,
        });
        onRecordQuery({
          id: `sql_${Date.now()}`,
          sql: sqlText.trim(),
          executedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          durationMs: res.durationMs,
          status: notConnected ? 'not_connected' : 'error',
          note: res.error || 'Execution failed',
        });
        return;
      }

      const msg = `${res.command || 'QUERY'} succeeded · ${res.rowCount} row(s) affected/returned`;
      setResult({
        ok: true,
        columns: res.columns,
        rows: res.rows,
        rowCount: res.rowCount,
        durationMs: res.durationMs,
        message: msg,
      });
      onRecordQuery({
        id: `sql_${Date.now()}`,
        sql: sqlText.trim(),
        executedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        durationMs: res.durationMs,
        status: 'executed',
        rowCount: res.rowCount,
        note: msg,
      });
      if (/^\s*(create|alter|drop|insert|update|delete|truncate)\b/i.test(sqlText)) {
        await onRefreshLiveTables();
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleFormat = async () => {
    setIsFormatting(true);
    try {
      const formatted = await formatSqlStatement(sqlText);
      setSqlText(formatted);
    } finally {
      setIsFormatting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-9 space-y-5 min-w-0">
        {!sqlConnected && (
          <div className="px-4 py-3 rounded-2xl card-glass-purple flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#DDD6FE]">
              <strong className="text-white font-medium">Supabase SQL: Not Configured.</strong>{' '}
              Draft and format SQL queries anytime. To run live queries, add{' '}
              <span className="font-mono text-[#42B9FF]">SUPABASE_DB_URL</span> in{' '}
              <span className="font-medium">Settings &gt; Secrets</span>.
            </span>
            <button
              type="button"
              onClick={onOpenConnectModal}
              className="px-3 py-1.5 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/15 hover:bg-white/5 shrink-0 transition-colors"
            >
              Setup Instructions
            </button>
          </div>
        )}

        <div className="rounded-2xl card-glass-purple overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-[#DDD6FE] mr-1">Quick Queries:</span>
              {tables.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSqlText(`SELECT * FROM ${t.schema}.${t.name} LIMIT 25;`)}
                  className="text-[11px] font-mono text-[#B6A8D9] hover:text-white px-2.5 py-0.5 rounded-lg bg-[#080817] border border-white/10 hover:border-[#8257FF]/45 transition-colors"
                >
                  {t.name}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isFormatting || !sqlText.trim()}
                onClick={handleFormat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#080817] border border-white/10 hover:border-[#8257FF]/45 rounded-xl disabled:opacity-40 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
                <span>{isFormatting ? 'Formatting...' : 'Format SQL'}</span>
              </button>

              <button
                type="button"
                disabled={isRunning || !sqlText.trim()}
                onClick={() => runQuery(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-50"
              >
                {isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isRunning ? 'Executing...' : 'Execute Query'}</span>
              </button>
            </div>
          </div>

          <div className="h-56 bg-[#080817]">
            <Editor
              height="100%"
              language="sql"
              theme="projectforge-midnight"
              beforeMount={handleBeforeMount}
              value={sqlText}
              onChange={(val) => setSqlText(val ?? '')}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                automaticLayout: true,
                padding: { top: 12, bottom: 12 },
              }}
            />
          </div>
        </div>

        {/* Destructive SQL Approval Prompt */}
        {pendingDestructive && (
          <div className="p-4 rounded-2xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[#DDD6FE]">
              <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-medium text-white">Destructive SQL Statement Detected</p>
                <p className="text-[11px] text-[#B6A8D9] mt-0.5">
                  Contains: <span className="font-mono text-[#DDD6FE]">{pendingDestructive.join(', ')}</span>.
                  Confirm execution before running against the database.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingDestructive(null)}
                className="px-3 py-1.5 text-xs text-[#DDD6FE] rounded-xl border border-white/15 hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => runQuery(true)}
                className="px-3 py-1.5 text-xs font-medium text-white rounded-xl bg-[#8257FF] hover:bg-[#936DFF] transition-colors"
              >
                Approve &amp; Execute
              </button>
            </div>
          </div>
        )}

        {/* Query Results */}
        {result && (
          <div className="rounded-2xl card-glass-purple overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-3 text-xs">
              <span className={result.ok ? 'text-[#42B9FF]' : 'text-[#C4B5FD]'}>
                {result.message}
              </span>
              <span className="font-mono text-[#B6A8D9] tabular-nums shrink-0">
                {result.durationMs} ms
              </span>
            </div>

            {result.columns.length > 0 && (
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#080817]/75 text-[#B6A8D9] border-b border-white/10">
                    <tr>
                      {result.columns.map((col) => (
                        <th key={col} className="px-4 py-2.5 font-mono font-medium whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {result.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                        {result.columns.map((col) => (
                          <td key={col} className="px-4 py-2.5 font-mono text-[#DDD6FE] whitespace-nowrap">
                            {row[col] === null || row[col] === undefined
                              ? 'null'
                              : typeof row[col] === 'object'
                                ? JSON.stringify(row[col])
                                : String(row[col])}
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

      {/* Query History Sidebar */}
      <div className="lg:col-span-3 rounded-2xl card-glass-purple flex flex-col max-h-[520px] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2 text-xs font-medium text-white">
          <Clock className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
          <span>Query History</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-white/10">
          {history.length === 0 ? (
            <div className="p-4 text-xs text-[#B6A8D9]">
              Executed queries will appear here with duration and status.
            </div>
          ) : (
            history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSqlText(item.sql)}
                className="w-full text-left p-3 hover:bg-white/[0.03] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      item.status === 'executed'
                        ? 'text-[#42B9FF]'
                        : item.status === 'not_connected'
                          ? 'text-[#B6A8D9]'
                          : 'text-[#C4B5FD]'
                    }
                  >
                    {item.status === 'executed'
                      ? 'Executed'
                      : item.status === 'not_connected'
                        ? 'Not Configured'
                        : 'Error'}
                  </span>
                  <span className="font-mono text-[#B6A8D9]/75">{item.executedAt}</span>
                </div>
                <p className="font-mono text-[11px] text-[#DDD6FE] line-clamp-2">{item.sql}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
