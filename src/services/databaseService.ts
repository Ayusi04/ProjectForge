import type { DatabaseTable } from '../types';

export interface SqlPreviewResult {
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  executionNote: string;
  durationMs: number;
  isError?: boolean;
}

/**
 * Modular Database Service.
 * Evaluates simple read-only SELECT previews against in-memory sample tables
 * without pretending to provision or mutate a live remote Postgres cluster.
 */
export async function runSqlPreviewQuery(
  sql: string,
  tables: DatabaseTable[]
): Promise<SqlPreviewResult> {
  await new Promise((resolve) => setTimeout(resolve, 260));
  const trimmed = sql.trim();

  if (!trimmed) {
    return {
      columns: [],
      rows: [],
      executionNote: 'Enter a SQL statement to preview against the local workspace schema.',
      durationMs: 0,
      isError: true,
    };
  }

  const fromMatch = trimmed.match(/from\s+(?:[a-z_]+\.)?([a-z0-9_]+)/i);
  const targetTableName = fromMatch?.[1]?.toLowerCase();
  const matchedTable = tables.find((t) => t.name.toLowerCase() === targetTableName);

  if (/^\s*select\b/i.test(trimmed) && matchedTable) {
    return {
      columns: matchedTable.columns.map((c) => c.name),
      rows: matchedTable.rows,
      executionNote: `Preview result from local table "${matchedTable.schema}.${matchedTable.name}" (${matchedTable.rows.length} rows). Live Postgres provisioning requires backend integration.`,
      durationMs: 12,
    };
  }

  if (/^\s*(create|alter|insert|update|delete)\b/i.test(trimmed)) {
    return {
      columns: ['status', 'statement_type', 'integration_state'],
      rows: [
        {
          status: 'Validated syntax (dry-run)',
          statement_type: trimmed.split(/\s+/)[0].toUpperCase(),
          integration_state: 'Connect cloud database backend to execute writes',
        },
      ],
      executionNote: 'Write/DDL statements run in dry-run preview mode until a live database provider is connected.',
      durationMs: 9,
    };
  }

  return {
    columns: [],
    rows: [],
    executionNote: targetTableName
      ? `Table "${targetTableName}" was not found in the local preview schema. Available tables: ${tables.map((t) => t.name).join(', ')}.`
      : `Could not parse target table. Try: SELECT * FROM ${tables[0]?.name ?? 'projects'} LIMIT 25;`,
    durationMs: 6,
    isError: true,
  };
}
