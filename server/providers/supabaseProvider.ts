import type { DatabaseProviderAdapter } from '../providers/databaseProvider.ts';
import { getSupabaseConnectionStatus } from '../services/supabaseService.ts';

export const supabaseProviderAdapter: DatabaseProviderAdapter = {
  id: 'supabase',
  name: 'Supabase',
  async getStatus() {
    return getSupabaseConnectionStatus(false);
  },
  async testConnection() {
    return getSupabaseConnectionStatus(true);
  },
};
