import { authorizedFetch, requestDestructiveChallenge } from './authClientService';

export interface SqlExecutionResponse {
  ok: boolean;
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  rowCount: number;
  durationMs: number;
  command?: string;
  error?: string;
  code?: string;
  destructiveStatements?: string[];
}

export async function formatSqlStatement(sql: string): Promise<string> {
  try {
    const res = await authorizedFetch('/api/database/sql/format', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql }),
    });
    if (!res.ok) return sql;
    const data = (await res.json()) as { formattedSql?: string };
    return data.formattedSql ?? sql;
  } catch {
    return sql;
  }
}

export async function executeSqlStatement(
  sql: string,
  approvedDestructive = false
): Promise<SqlExecutionResponse> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (approvedDestructive) {
      const challenge = await requestDestructiveChallenge('sql.execute', sql.trim());
      if (!challenge.ok || !challenge.challengeToken) {
        return {
          ok: false,
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: 0,
          error: challenge.error || 'Could not obtain confirmation challenge.',
          code: challenge.code || 'DESTRUCTIVE_APPROVAL_REQUIRED',
        };
      }
      headers['X-Destructive-Confirmation'] = challenge.challengeToken;
    }

    const res = await authorizedFetch('/api/database/sql/execute', {
      method: 'POST',
      headers,
      body: JSON.stringify({ sql }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<SqlExecutionResponse>;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        durationMs: data.durationMs ?? 0,
        error: data.error || `SQL execution failed (${res.status})`,
        code: data.code,
        destructiveStatements: data.destructiveStatements,
      };
    }
    return {
      ok: true,
      columns: data.columns ?? [],
      rows: data.rows ?? [],
      rowCount: data.rowCount ?? 0,
      durationMs: data.durationMs ?? 0,
      command: data.command,
    };
  } catch (err) {
    return {
      ok: false,
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: 0,
      error: err instanceof Error ? err.message : 'Network error executing SQL query.',
    };
  }
}
