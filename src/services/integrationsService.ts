import type {
  AIModelOption,
  CloudProviderInfo,
  GitHubAuthStatus,
  PaymentProviderReadiness,
  SupabaseConnectionStatus,
} from '../types';
import { authorizedFetch } from './authClientService';
import type { DatabaseProviderOption } from './supabaseService';

export interface IntegrationsOverviewStatus {
  supabase: SupabaseConnectionStatus & {
    providers: DatabaseProviderOption[];
  };
  github: GitHubAuthStatus;
  aiProviders: AIModelOption[];
  cloudProviders: CloudProviderInfo[];
  paymentProviders?: PaymentProviderReadiness[];
}

export async function fetchIntegrationsOverview(): Promise<{
  ok: boolean;
  data?: IntegrationsOverviewStatus;
  error?: string;
}> {
  try {
    const res = await authorizedFetch('/api/integrations/status');
    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch integration status (${res.status})`,
      };
    }
    const data = (await res.json()) as IntegrationsOverviewStatus;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Unable to reach server to check integration status.',
    };
  }
}
