export type DatabaseProviderId = 'supabase' | 'postgresql' | 'neon';

export interface DatabaseProviderDescriptor {
  id: DatabaseProviderId;
  name: string;
  description: string;
  available: boolean;
  configured: boolean;
  optional: boolean;
  envVars: string[];
}

export interface ProviderConnectionStatus {
  provider: DatabaseProviderId;
  connected: boolean;
  sqlConnected: boolean;
  urlConfigured: boolean;
  anonKeyConfigured: boolean;
  serviceRoleConfigured: boolean;
  dbUrlConfigured: boolean;
  projectRef: string | null;
  databaseSizeBytes: number | null;
  databaseSizeLabel: string;
  latencyMs: number | null;
  error?: string;
}

export interface DatabaseProviderAdapter {
  id: DatabaseProviderId;
  name: string;
  getStatus(): Promise<ProviderConnectionStatus>;
  testConnection(): Promise<ProviderConnectionStatus>;
}

export function getRegisteredDatabaseProviders(supabaseConfigured: boolean): DatabaseProviderDescriptor[] {
  return [
    {
      id: 'supabase',
      name: 'Supabase (Postgres + Auth + Storage)',
      description: 'Default backend provider with Row Level Security, Auth Admin, and Storage buckets',
      available: true,
      configured: supabaseConfigured,
      optional: true,
      envVars: ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_DB_URL'],
    },
    {
      id: 'postgresql',
      name: 'Managed PostgreSQL',
      description: 'Direct PostgreSQL cluster integration (extensible provider adapter)',
      available: false,
      configured: false,
      optional: true,
      envVars: ['DATABASE_URL'],
    },
    {
      id: 'neon',
      name: 'Neon Serverless Postgres',
      description: 'Branchable serverless Postgres adapter (extensible provider slot)',
      available: false,
      configured: false,
      optional: true,
      envVars: ['NEON_DATABASE_URL'],
    },
  ];
}
