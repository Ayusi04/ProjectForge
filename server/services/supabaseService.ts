import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import type { ProviderConnectionStatus } from '../providers/databaseProvider.ts';

let cachedSupabaseUrl = '';
let cachedServiceKey = '';
let cachedClient: SupabaseClient | null = null;

let cachedDbUrl = '';
let cachedPool: Pool | null = null;

export function getSupabaseEnvFlags() {
  const url = process.env.SUPABASE_URL?.trim() || '';
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim() || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  const dbUrl = process.env.SUPABASE_DB_URL?.trim() || '';

  let projectRef: string | null = null;
  if (url) {
    try {
      const parsed = new URL(url);
      const hostParts = parsed.hostname.split('.');
      projectRef = hostParts[0] || parsed.hostname;
    } catch {
      projectRef = null;
    }
  }

  return {
    url,
    anonKey,
    serviceRoleKey,
    dbUrl,
    urlConfigured: Boolean(url),
    anonKeyConfigured: Boolean(anonKey),
    serviceRoleConfigured: Boolean(serviceRoleKey),
    dbUrlConfigured: Boolean(dbUrl),
    projectRef,
  };
}

export function createSupabaseNotConfiguredError(detail?: string) {
  return Object.assign(
    new Error(
      detail ||
        'Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (and SUPABASE_DB_URL for direct SQL/DDL) in server environment secrets to run live backend operations.'
    ),
    {
      code: 'SUPABASE_NOT_CONFIGURED',
      status: 503,
      provider: 'supabase',
    }
  );
}

export function getSupabaseAdminClient(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseEnvFlags();
  if (!url || !serviceRoleKey) {
    throw createSupabaseNotConfiguredError();
  }

  if (!cachedClient || cachedSupabaseUrl !== url || cachedServiceKey !== serviceRoleKey) {
    cachedSupabaseUrl = url;
    cachedServiceKey = serviceRoleKey;
    cachedClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return cachedClient;
}

export function getSupabasePgPool(): Pool {
  const { dbUrl } = getSupabaseEnvFlags();
  if (!dbUrl) {
    throw createSupabaseNotConfiguredError(
      'Direct PostgreSQL SQL execution requires SUPABASE_DB_URL in server secrets. Draft schemas and SQL generation remain available without it.'
    );
  }

  if (!cachedPool || cachedDbUrl !== dbUrl) {
    if (cachedPool) {
      void cachedPool.end().catch(() => {});
    }
    cachedDbUrl = dbUrl;
    cachedPool = new Pool({
      connectionString: dbUrl,
      max: 5,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      ssl: { rejectUnauthorized: false },
    });
  }

  return cachedPool;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function getSupabaseConnectionStatus(probeRemote = false): Promise<ProviderConnectionStatus> {
  const flags = getSupabaseEnvFlags();
  const hasRestCreds = flags.urlConfigured && flags.serviceRoleConfigured;

  if (!hasRestCreds && !flags.dbUrlConfigured) {
    return {
      provider: 'supabase',
      connected: false,
      sqlConnected: false,
      urlConfigured: flags.urlConfigured,
      anonKeyConfigured: flags.anonKeyConfigured,
      serviceRoleConfigured: flags.serviceRoleConfigured,
      dbUrlConfigured: flags.dbUrlConfigured,
      projectRef: flags.projectRef,
      databaseSizeBytes: null,
      databaseSizeLabel: 'Not Configured',
      latencyMs: null,
    };
  }

  if (!probeRemote) {
    return {
      provider: 'supabase',
      connected: hasRestCreds,
      sqlConnected: flags.dbUrlConfigured,
      urlConfigured: flags.urlConfigured,
      anonKeyConfigured: flags.anonKeyConfigured,
      serviceRoleConfigured: flags.serviceRoleConfigured,
      dbUrlConfigured: flags.dbUrlConfigured,
      projectRef: flags.projectRef,
      databaseSizeBytes: null,
      databaseSizeLabel: flags.dbUrlConfigured ? 'Connected (click Verify to measure)' : 'REST/Auth connected',
      latencyMs: null,
    };
  }

  const startedAt = Date.now();
  let connected = false;
  let sqlConnected = false;
  let databaseSizeBytes: number | null = null;
  let errorMessage: string | undefined;

  if (hasRestCreds) {
    try {
      const client = getSupabaseAdminClient();
      const { error } = await client.storage.listBuckets();
      if (error) {
        errorMessage = error.message;
      } else {
        connected = true;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : 'Failed to connect to Supabase API.';
    }
  }

  if (flags.dbUrlConfigured) {
    try {
      const pool = getSupabasePgPool();
      const result = await pool.query<{ size_bytes: string }>(
        'SELECT pg_database_size(current_database())::text AS size_bytes'
      );
      sqlConnected = true;
      connected = true;
      const parsedSize = Number(result.rows[0]?.size_bytes ?? '0');
      databaseSizeBytes = Number.isFinite(parsedSize) ? parsedSize : null;
    } catch (err) {
      const pgErr = err instanceof Error ? err.message : 'Failed to connect to Postgres via SUPABASE_DB_URL.';
      errorMessage = errorMessage ? `${errorMessage}; ${pgErr}` : pgErr;
    }
  }

  return {
    provider: 'supabase',
    connected,
    sqlConnected,
    urlConfigured: flags.urlConfigured,
    anonKeyConfigured: flags.anonKeyConfigured,
    serviceRoleConfigured: flags.serviceRoleConfigured,
    dbUrlConfigured: flags.dbUrlConfigured,
    projectRef: flags.projectRef,
    databaseSizeBytes,
    databaseSizeLabel: databaseSizeBytes !== null ? formatBytes(databaseSizeBytes) : connected ? 'Connected' : 'Not connected',
    latencyMs: Date.now() - startedAt,
    error: errorMessage,
  };
}
