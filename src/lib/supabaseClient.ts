import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface PublicAuthConfig {
  configured: boolean;
  url: string | null;
  anonKey: string | null;
}

let cachedConfig: PublicAuthConfig | null = null;
let configPromise: Promise<PublicAuthConfig> | null = null;
let cachedClient: SupabaseClient | null = null;
let cachedClientKey = '';

function readViteSupabaseEnv(): PublicAuthConfig | null {
  const url =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL
      ? String(import.meta.env.VITE_SUPABASE_URL).trim()
      : '';
  const anonKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY
      ? String(import.meta.env.VITE_SUPABASE_ANON_KEY).trim()
      : '';

  if (url && anonKey) {
    return { configured: true, url, anonKey };
  }
  return null;
}

export async function fetchPublicAuthConfig(forceRefresh = false): Promise<PublicAuthConfig> {
  if (!forceRefresh && cachedConfig) {
    return cachedConfig;
  }

  const fromVite = readViteSupabaseEnv();
  if (fromVite) {
    cachedConfig = fromVite;
    return fromVite;
  }

  if (!forceRefresh && configPromise) {
    return configPromise;
  }

  configPromise = (async () => {
    try {
      const res = await fetch('/api/auth/config', { credentials: 'include' });
      if (!res.ok) {
        return { configured: false, url: null, anonKey: null };
      }
      const data = (await res.json()) as Partial<PublicAuthConfig>;
      const resolved: PublicAuthConfig = {
        configured: Boolean(data.configured && data.url && data.anonKey),
        url: data.url ?? null,
        anonKey: data.anonKey ?? null,
      };
      cachedConfig = resolved;
      return resolved;
    } catch {
      return { configured: false, url: null, anonKey: null };
    } finally {
      configPromise = null;
    }
  })();

  return configPromise;
}

export async function getSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  const config = await fetchPublicAuthConfig();
  if (!config.configured || !config.url || !config.anonKey) {
    return null;
  }

  const key = `${config.url}::${config.anonKey}`;
  if (cachedClient && cachedClientKey === key) {
    return cachedClient;
  }

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedClientKey = key;
  return cachedClient;
}
