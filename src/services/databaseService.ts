import type { ApiUsageStat, DatabaseColumn, DatabaseTable } from '../types';
import { apiFetch, requestDatabaseApproval } from './apiClient';

export interface DatabaseMutationResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
}

async function postDbJson<T>(url: string, body: unknown): Promise<DatabaseMutationResult<T>> {
  try {
    const res = await apiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (!res.ok) {
      return {
        ok: false,
        error: payload.error || `Request failed (${res.status})`,
        code: payload.code,
      };
    }
    return { ok: true, data: payload };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling database API.',
    };
  }
}

export async function fetchLiveTables(schema?: string): Promise<DatabaseMutationResult<{ tables: DatabaseTable[] }>> {
  try {
    const query = schema ? `?schema=${encodeURIComponent(schema)}` : '';
    const res = await apiFetch(`/api/database/tables${query}`);
    const payload = (await res.json().catch(() => ({}))) as {
      tables?: DatabaseTable[];
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      return { ok: false, error: payload.error || 'Failed to load live tables.', code: payload.code };
    }
    return { ok: true, data: { tables: payload.tables ?? [] } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error loading live tables.' };
  }
}

export async function previewTableDdl(params: {
  schema: string;
  tableName: string;
  columns: DatabaseColumn[];
  rlsEnabled: boolean;
}): Promise<DatabaseMutationResult<{ ddl: string }>> {
  return postDbJson('/api/database/tables/ddl-preview', params);
}

export async function createLiveTable(params: {
  schema: string;
  tableName: string;
  columns: DatabaseColumn[];
  rlsEnabled: boolean;
}) {
  return postDbJson<{ ddl: string }>('/api/database/tables', params);
}

export async function renameLiveTable(schema: string, oldName: string, newName: string) {
  return postDbJson<{ ddl: string }>('/api/database/tables/rename', { schema, oldName, newName });
}

export async function dropLiveTable(schema: string, tableName: string, approved: boolean) {
  if (!approved) return { ok: false, error: 'Explicit confirmation is required.', code: 'DESTRUCTIVE_APPROVAL_REQUIRED' };
  const payload = { schema, tableName };
  const confirmation = await requestDatabaseApproval('table.drop', payload);
  if (!confirmation.token) return { ok: false, error: confirmation.error, code: 'DESTRUCTIVE_APPROVAL_REQUIRED' };
  return postDbJson<{ ddl: string }>('/api/database/tables/drop', { ...payload, approvalToken: confirmation.token });
}

export async function addLiveTableColumn(schema: string, tableName: string, column: DatabaseColumn) {
  return postDbJson<{ ddl: string }>('/api/database/tables/columns', { schema, tableName, column });
}

export async function insertLiveRow(
  schema: string,
  tableName: string,
  row: Record<string, string | number | boolean | null>
) {
  return postDbJson<{ row: Record<string, string | number | boolean | null> }>(
    '/api/database/tables/rows/insert',
    { schema, tableName, row }
  );
}

export async function updateLiveRow(
  schema: string,
  tableName: string,
  pkColumn: string,
  pkValue: string | number,
  updates: Record<string, string | number | boolean | null>
) {
  return postDbJson<{ row: Record<string, string | number | boolean | null> }>(
    '/api/database/tables/rows/update',
    { schema, tableName, pkColumn, pkValue, updates }
  );
}

export async function deleteLiveRow(
  schema: string,
  tableName: string,
  pkColumn: string,
  pkValue: string | number,
  approved: boolean
) {
  if (!approved) return { ok: false, error: 'Explicit confirmation is required.', code: 'DESTRUCTIVE_APPROVAL_REQUIRED' };
  const payload = { schema, tableName, pkColumn, pkValue };
  const confirmation = await requestDatabaseApproval('row.delete', payload);
  if (!confirmation.token) return { ok: false, error: confirmation.error, code: 'DESTRUCTIVE_APPROVAL_REQUIRED' };
  return postDbJson<{ deleted: boolean }>('/api/database/tables/rows/delete', {
    ...payload,
    approvalToken: confirmation.token,
  });
}

export async function fetchApiUsageMetrics(): Promise<ApiUsageStat[]> {
  try {
    const res = await apiFetch('/api/database/api-usage');
    if (!res.ok) return [];
    const data = (await res.json()) as { metrics?: ApiUsageStat[] };
    return Array.isArray(data.metrics) ? data.metrics : [];
  } catch {
    return [];
  }
}
