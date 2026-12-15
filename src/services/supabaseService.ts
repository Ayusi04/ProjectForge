import type { DatabaseProviderId, SupabaseConnectionStatus } from '../types';
import { authorizedFetch } from './authClientService';

export interface DatabaseProviderOption {
  id: DatabaseProviderId;
  name: string;
  description: string;
  available: boolean;
  configured: boolean;
  optional: boolean;
  envVars: string[];
}

export interface DatabaseStatusResponse {
  status: SupabaseConnectionStatus;
  providers: DatabaseProviderOption[];
}

const FALLBACK_STATUS: SupabaseConnectionStatus = {
  provider: 'supabase',
  connected: false,
  sqlConnected: false,
  urlConfigured: false,
  anonKeyConfigured: false,
  serviceRoleConfigured: false,
  dbUrlConfigured: false,
  projectRef: null,
  databaseSizeBytes: null,
  databaseSizeLabel: 'Not connected',
  latencyMs: null,
};

export async function fetchDatabaseStatus(): Promise<DatabaseStatusResponse> {
  try {
    const res = await authorizedFetch('/api/database/status');
    if (!res.ok) {
      return { status: FALLBACK_STATUS, providers: [] };
    }
    return (await res.json()) as DatabaseStatusResponse;
  } catch {
    return { status: FALLBACK_STATUS, providers: [] };
  }
}

export async function testSupabaseConnection(): Promise<DatabaseStatusResponse> {
  try {
    const res = await authorizedFetch('/api/database/test-connection', { method: 'POST' });
    if (!res.ok) {
      return { status: FALLBACK_STATUS, providers: [] };
    }
    return (await res.json()) as DatabaseStatusResponse;
  } catch {
    return {
      status: {
        ...FALLBACK_STATUS,
        error: 'Unable to reach ProjectForge backend to test Supabase connection.',
      },
      providers: [],
    };
  }
}
