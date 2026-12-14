import { getSupabasePgPool } from './supabaseService.ts';

export interface ColumnDefinitionInput {
  name: string;
  type: string;
  nullable: boolean;
  isPrimary?: boolean;
  unique?: boolean;
  defaultValue?: string;
  referencesTable?: string;
  referencesColumn?: string;
  onDelete?: 'CASCADE' | 'SET NULL' | 'RESTRICT';
}

export interface ApiUsageEntry {
  endpoint: string;
  method: string;
  requests: number;
  errors: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  lastCalledAt: string;
}

const ALLOWED_TYPES = new Set([
  'uuid',
  'text',
  'varchar(255)',
  'varchar(64)',
  'varchar(7)',
  'integer',
  'bigint',
  'numeric',
  'boolean',
  'timestamptz',
  'date',
  'jsonb',
]);

const apiUsageMap = new Map<string, ApiUsageEntry>();

export function recordApiUsage(endpoint: string, method: string, latencyMs: number, isError: boolean) {
  const key = `${method.toUpperCase()} ${endpoint}`;
  const existing = apiUsageMap.get(key);
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (!existing) {
    apiUsageMap.set(key, {
      endpoint,
      method: method.toUpperCase(),
      requests: 1,
      errors: isError ? 1 : 0,
      totalLatencyMs: latencyMs,
      avgLatencyMs: Math.round(latencyMs),
      lastCalledAt: now,
    });
    return;
  }

  const nextReq = existing.requests + 1;
  const nextLatency = existing.totalLatencyMs + latencyMs;
  existing.requests = nextReq;
  existing.errors += isError ? 1 : 0;
  existing.totalLatencyMs = nextLatency;
  existing.avgLatencyMs = Math.round(nextLatency / nextReq);
  existing.lastCalledAt = now;
}

export function getApiUsageMetrics() {
  return Array.from(apiUsageMap.values()).map(({ totalLatencyMs: _omit, ...rest }) => rest);
}

export function assertSqlIdentifier(identifier: string, label = 'identifier'): string {
  const trimmed = identifier.trim();
  if (!/^[a-z_][a-z0-9_]{0,62}$/i.test(trimmed)) {
    throw Object.assign(
      new Error(`Invalid ${label} "${identifier}". Use letters, numbers, and underscores only.`),
      { status: 400 }
    );
  }
  return trimmed;
}

export function normalizeSqlColumnType(rawType: string): string {
  const normalized = rawType.trim().toLowerCase();
  if (ALLOWED_TYPES.has(normalized)) return normalized;
  if (/^varchar\(\d{1,4}\)$/.test(normalized)) return normalized;
  throw Object.assign(new Error(`Unsupported column type "${rawType}".`), { status: 400 });
}

function sanitizeDefaultExpression(rawDefault?: string): string | null {
  if (!rawDefault || !rawDefault.trim()) return null;
  const val = rawDefault.trim();
  if (/^(gen_random_uuid\(\)|now\(\)|true|false|null)$/i.test(val)) return val;
  if (/^-?\d+(\.\d+)?$/.test(val)) return val;
  if (/^'[^']*'$/.test(val)) return val;
  if (/^[a-z0-9_ .-]{1,80}$/i.test(val)) {
    return `'${val.replace(/'/g, "''")}'`;
  }
  throw Object.assign(
    new Error(`Unsupported default expression "${rawDefault}". Use a literal, now(), or gen_random_uuid().`),
    { status: 400 }
  );
}

export function quoteIdent(id: string): string {
  return `"${id.replace(/"/g, '""')}"`;
}

export function buildCreateTableDdl(params: {
  schema: string;
  tableName: string;
  columns: ColumnDefinitionInput[];
  rlsEnabled: boolean;
}): string {
  const schema = assertSqlIdentifier(params.schema, 'schema name');
  const tableName = assertSqlIdentifier(params.tableName, 'table name');
  if (!Array.isArray(params.columns) || params.columns.length === 0) {
    throw Object.assign(new Error('Table must contain at least one column.'), { status: 400 });
  }

  const colDefs = params.columns.map((col) => {
    const colName = assertSqlIdentifier(col.name, 'column name');
    const colType = normalizeSqlColumnType(col.type);
    const parts = [`  ${quoteIdent(colName)} ${colType}`];
    if (col.isPrimary) parts.push('PRIMARY KEY');
    if (!col.nullable && !col.isPrimary) parts.push('NOT NULL');
    if (col.unique && !col.isPrimary) parts.push('UNIQUE');
    const def = sanitizeDefaultExpression(col.defaultValue);
    if (def) parts.push(`DEFAULT ${def}`);
    if (col.referencesTable && col.referencesColumn) {
      const refTbl = assertSqlIdentifier(col.referencesTable, 'referenced table');
      const refCol = assertSqlIdentifier(col.referencesColumn, 'referenced column');
      const onDelete = col.onDelete && ['CASCADE', 'SET NULL', 'RESTRICT'].includes(col.onDelete)
        ? ` ON DELETE ${col.onDelete}`
        : '';
      parts.push(`REFERENCES ${quoteIdent(schema)}.${quoteIdent(refTbl)}(${quoteIdent(refCol)})${onDelete}`);
    }
    return parts.join(' ');
  });

  const statements = [
    `CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)};`,
    `CREATE TABLE ${quoteIdent(schema)}.${quoteIdent(tableName)} (\n${colDefs.join(',\n')}\n);`,
  ];

  if (params.rlsEnabled) {
    statements.push(`ALTER TABLE ${quoteIdent(schema)}.${quoteIdent(tableName)} ENABLE ROW LEVEL SECURITY;`);
  }

  return statements.join('\n\n');
}

export async function listLiveSchemaTables(schemaFilter?: string) {
  const pool = getSupabasePgPool();
  const targetSchema = schemaFilter ? assertSqlIdentifier(schemaFilter, 'schema') : null;

  const tablesQuery = targetSchema
    ? `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE' ORDER BY table_name`
    : `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'auth', 'storage', 'realtime', 'supabase_functions', 'extensions', 'vault') AND table_type = 'BASE TABLE' ORDER BY table_schema, table_name`;

  const tablesRes = targetSchema
    ? await pool.query<{ table_schema: string; table_name: string }>(tablesQuery, [targetSchema])
    : await pool.query<{ table_schema: string; table_name: string }>(tablesQuery);

  const tables = [];
  for (const row of tablesRes.rows) {
    const colRes = await pool.query<{
      column_name: string;
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2
       ORDER BY ordinal_position`,
      [row.table_schema, row.table_name]
    );

    const previewRes = await pool.query(
      `SELECT * FROM ${quoteIdent(row.table_schema)}.${quoteIdent(row.table_name)} LIMIT 50`
    );

    tables.push({
      id: `live_${row.table_schema}_${row.table_name}`,
      schema: row.table_schema,
      name: row.table_name,
      rowCount: previewRes.rows.length,
      sizeLabel: 'Live',
      rlsEnabled: true,
      columns: colRes.rows.map((c) => ({
        name: c.column_name,
        type: c.data_type,
        nullable: c.is_nullable === 'YES',
        isPrimary: c.column_name === 'id',
        defaultValue: c.column_default ?? undefined,
      })),
      rows: previewRes.rows,
    });
  }

  return tables;
}

export async function executeLiveCreateTable(params: {
  schema: string;
  tableName: string;
  columns: ColumnDefinitionInput[];
  rlsEnabled: boolean;
}) {
  const ddl = buildCreateTableDdl(params);
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}

export async function executeLiveRenameTable(schema: string, oldName: string, newName: string) {
  const safeSchema = assertSqlIdentifier(schema, 'schema');
  const safeOld = assertSqlIdentifier(oldName, 'current table name');
  const safeNew = assertSqlIdentifier(newName, 'new table name');
  const ddl = `ALTER TABLE ${quoteIdent(safeSchema)}.${quoteIdent(safeOld)} RENAME TO ${quoteIdent(safeNew)};`;
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}

export async function executeLiveDropTable(schema: string, tableName: string, approved: boolean) {
  if (!approved) {
    throw Object.assign(
      new Error('Approval is required before dropping a database table.'),
      { code: 'DESTRUCTIVE_APPROVAL_REQUIRED', status: 409 }
    );
  }
  const safeSchema = assertSqlIdentifier(schema, 'schema');
  const safeTable = assertSqlIdentifier(tableName, 'table name');
  const ddl = `DROP TABLE IF EXISTS ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} CASCADE;`;
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}

export async function executeLiveAddColumn(schema: string, tableName: string, column: ColumnDefinitionInput) {
  const safeSchema = assertSqlIdentifier(schema, 'schema');
  const safeTable = assertSqlIdentifier(tableName, 'table name');
  const safeCol = assertSqlIdentifier(column.name, 'column name');
  const colType = normalizeSqlColumnType(column.type);
  const parts = [`ALTER TABLE ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} ADD COLUMN ${quoteIdent(safeCol)} ${colType}`];
  if (!column.nullable) parts.push('NOT NULL');
  if (column.unique) parts.push('UNIQUE');
  const def = sanitizeDefaultExpression(column.defaultValue);
  if (def) parts.push(`DEFAULT ${def}`);
  const ddl = `${parts.join(' ')};`;
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}

export async function executeLiveInsertRow(
  schema: string,
  tableName: string,
  row: Record<string, string | number | boolean | null>
) {
  const safeSchema = assertSqlIdentifier(schema, 'schema');
  const safeTable = assertSqlIdentifier(tableName, 'table name');
  const entries = Object.entries(row).filter(([, v]) => v !== undefined);
  if (entries.length === 0) {
    throw Object.assign(new Error('Row payload cannot be empty.'), { status: 400 });
  }

  const cols = entries.map(([k]) => quoteIdent(assertSqlIdentifier(k, 'column name')));
  const placeholders = entries.map((_, idx) => `$${idx + 1}`);
  const values = entries.map(([, v]) => v);

  const sql = `INSERT INTO ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} (${cols.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *;`;
  const pool = getSupabasePgPool();
  const res = await pool.query(sql, values);
  return { row: res.rows[0] };
}

export async function executeLiveUpdateRow(
  schema: string,
  tableName: string,
  pkColumn: string,
  pkValue: string | number,
  updates: Record<string, string | number | boolean | null>
) {
  const safeSchema = assertSqlIdentifier(schema, 'schema');
  const safeTable = assertSqlIdentifier(tableName, 'table name');
  const safePk = assertSqlIdentifier(pkColumn, 'primary key column');
  const entries = Object.entries(updates).filter(([k, v]) => k !== safePk && v !== undefined);
  if (entries.length === 0) {
    throw Object.assign(new Error('No columns provided to update.'), { status: 400 });
  }

  const assignments = entries.map(
    ([k], idx) => `${quoteIdent(assertSqlIdentifier(k, 'column name'))} = $${idx + 1}`
  );
  const values = [...entries.map(([, v]) => v), pkValue];
  const sql = `UPDATE ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} SET ${assignments.join(', ')} WHERE ${quoteIdent(safePk)} = $${values.length} RETURNING *;`;
  const pool = getSupabasePgPool();
  const res = await pool.query(sql, values);
  return { row: res.rows[0] };
}

export async function executeLiveDeleteRow(
  schema: string,
  tableName: string,
  pkColumn: string,
  pkValue: string | number,
  approved: boolean
) {
  if (!approved) {
    throw Object.assign(new Error('Confirmation required before deleting a record.'), {
      code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      status: 409,
    });
  }
  const safeSchema = assertSqlIdentifier(schema, 'schema');
  const safeTable = assertSqlIdentifier(tableName, 'table name');
  const safePk = assertSqlIdentifier(pkColumn, 'primary key column');
  const sql = `DELETE FROM ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} WHERE ${quoteIdent(safePk)} = $1;`;
  const pool = getSupabasePgPool();
  await pool.query(sql, [pkValue]);
  return { deleted: true };
}
