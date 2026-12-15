import { authenticatedFetch } from './supabaseAuthClient';

export const apiFetch = authenticatedFetch;

export async function requestDatabaseApproval(
  operation: string,
  payload: Record<string, unknown>
): Promise<{ token?: string; error?: string }> {
  try {
    const response = await apiFetch('/api/database/destructive-confirmations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, payload }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      token?: string;
      error?: string;
    };
    if (!response.ok || !result.token) {
      return { error: result.error || 'A verified administrator confirmation is required.' };
    }
    return { token: result.token };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Unable to confirm this operation.' };
  }
}
