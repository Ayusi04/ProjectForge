import type { DatabaseUserRecord } from '../types';
import { apiFetch, requestDatabaseApproval } from './apiClient';

export async function fetchLiveAuthUsers(): Promise<{
  ok: boolean;
  users: DatabaseUserRecord[];
  error?: string;
  code?: string;
}> {
  try {
    const res = await apiFetch('/api/database/auth/users');
    const data = (await res.json().catch(() => ({}))) as {
      users?: DatabaseUserRecord[];
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      return { ok: false, users: [], error: data.error, code: data.code };
    }
    return { ok: true, users: data.users ?? [] };
  } catch (err) {
    return {
      ok: false,
      users: [],
      error: err instanceof Error ? err.message : 'Failed to load authentication users.',
    };
  }
}

export async function createLiveAuthUser(params: {
  email: string;
  password: string;
}): Promise<{ ok: boolean; user?: DatabaseUserRecord; error?: string; code?: string }> {
  try {
    const res = await apiFetch('/api/database/auth/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, emailConfirm: true }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: DatabaseUserRecord;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Failed to create user.', code: data.code };
    }
    return { ok: true, user: data.user };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error creating auth user.',
    };
  }
}

export async function resetLiveAuthUserPassword(
  userId: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    const res = await apiFetch('/api/database/auth/users/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, newPassword }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Failed to update password.', code: data.code };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error resetting password.' };
  }
}

export async function deleteLiveAuthUser(
  userId: string,
  approved: boolean
): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    if (!approved) return { ok: false, error: 'Explicit confirmation is required.', code: 'DESTRUCTIVE_APPROVAL_REQUIRED' };
    const confirmation = await requestDatabaseApproval('auth.user.delete', { userId });
    if (!confirmation.token) return { ok: false, error: confirmation.error, code: 'DESTRUCTIVE_APPROVAL_REQUIRED' };
    const res = await apiFetch('/api/database/auth/users/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, approvalToken: confirmation.token }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Failed to delete user.', code: data.code };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error deleting user.' };
  }
}
