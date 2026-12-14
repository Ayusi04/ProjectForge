import { getSupabasePgPool } from './supabaseService.ts';

export interface SqlSafetyAnalysis {
  isDestructive: boolean;
  destructiveStatements: string[];
  statementType: string;
}

export interface LiveSqlExecutionResult {
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  rowCount: number;
  durationMs: number;
  command: string;
}

function stripSqlCommentsAndLiterals(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''");
}

export function analyzeSqlSafety(sql: string): SqlSafetyAnalysis {
  const cleaned = stripSqlCommentsAndLiterals(sql);
  const destructiveStatements: string[] = [];

  const patterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /\bdrop\s+table\b/i, label: 'DROP TABLE' },
    { regex: /\bdrop\s+schema\b/i, label: 'DROP SCHEMA' },
    { regex: /\bdrop\s+database\b/i, label: 'DROP DATABASE' },
    { regex: /\btruncate\b/i, label: 'TRUNCATE' },
    { regex: /\bdelete\s+from\b/i, label: 'DELETE FROM' },
    { regex: /\balter\s+table\b[\s\S]*?\bdrop\s+column\b/i, label: 'ALTER TABLE DROP COLUMN' },
  ];

  for (const { regex, label } of patterns) {
    if (regex.test(cleaned)) {
      destructiveStatements.push(label);
    }
  }

  const firstToken = cleaned.trim().split(/\s+/)[0]?.toUpperCase() || 'SQL';

  return {
    isDestructive: destructiveStatements.length > 0,
    destructiveStatements,
    statementType: firstToken,
  };
}

export function formatSqlQuery(rawSql: string): string {
  const normalized = rawSql.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';

  const keywords = [
    'SELECT',
    'FROM',
    'WHERE',
    'INNER JOIN',
    'LEFT JOIN',
    'RIGHT JOIN',
    'JOIN',
    'ON',
    'GROUP BY',
    'HAVING',
    'ORDER BY',
    'LIMIT',
    'OFFSET',
    'INSERT INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE FROM',
    'CREATE TABLE',
    'ALTER TABLE',
    'DROP TABLE',
    'RETURNING',
  ];

  let formatted = normalized;
  for (const kw of keywords) {
    const regex = new RegExp(`\\b${kw}\\b`, 'gi');
    formatted = formatted.replace(regex, kw);
  }

  const lineBreakKeywords = [
    'FROM',
    'WHERE',
    'INNER JOIN',
    'LEFT JOIN',
    'RIGHT JOIN',
    'JOIN',
    'GROUP BY',
    'HAVING',
    'ORDER BY',
    'LIMIT',
    'VALUES',
    'SET',
    'RETURNING',
  ];

  for (const kw of lineBreakKeywords) {
    const regex = new RegExp(`\\s+(${kw})\\b`, 'g');
    formatted = formatted.replace(regex, `\n$1`);
  }

  return formatted;
}

export async function executeLiveSql(
  rawSql: string,
  approvedDestructive = false
): Promise<LiveSqlExecutionResult> {
  const sql = rawSql.trim();
  if (!sql) {
    throw Object.assign(new Error('SQL query cannot be empty.'), { status: 400 });
  }
  if (sql.length > 50_000) {
    throw Object.assign(new Error('SQL payload exceeds 50,000 character limit.'), { status: 400 });
  }

  const safety = analyzeSqlSafety(sql);
  if (safety.isDestructive && !approvedDestructive) {
    throw Object.assign(
      new Error(
        `Approval required before executing destructive operations (${safety.destructiveStatements.join(', ')}).`
      ),
      {
        code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
        status: 409,
        destructiveStatements: safety.destructiveStatements,
      }
    );
  }

  const pool = getSupabasePgPool();
  const startedAt = Date.now();
  const client = await pool.connect();

  try {
    const result = await client.query(sql);
    const lastResult = Array.isArray(result) ? result[result.length - 1] : result;
    const fields = lastResult?.fields ?? [];
    const columns = fields.map((f: { name: string }) => f.name);
    const rows = (lastResult?.rows ?? []) as Record<string, string | number | boolean | null>[];

    return {
      columns,
      rows,
      rowCount: typeof lastResult?.rowCount === 'number' ? lastResult.rowCount : rows.length,
      durationMs: Date.now() - startedAt,
      command: lastResult?.command || safety.statementType,
    };
  } finally {
    client.release();
  }
}
