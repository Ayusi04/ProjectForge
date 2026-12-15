import type { DatabaseUserRecord } from '../types';
import { authorizedFetch, requestDestructiveChallenge } from './authClientService';

export async function fetchLiveAuthUsers(): Promise<{
  ok: boolean;
  users: DatabaseUserRecord[];
  error?: string;
  code?: string;
}> {
  try {
    const res = await authorizedFetch('/api/database/auth/users');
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
    const res = await authorizedFetch('/api/database/auth/users', {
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
    const res = await authorizedFetch('/api/database/auth/users/password', {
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
  if (!approved) {
    return {
      ok: false,
      error: 'Explicit confirmation is required before deleting a user.',
      code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
    };
  }
  try {
    const challenge = await requestDestructiveChallenge('auth.users.delete', userId.trim());
    if (!challenge.ok || !challenge.challengeToken) {
      return {
        ok: false,
        error: challenge.error || 'Could not issue confirmation challenge.',
        code: challenge.code || 'DESTRUCTIVE_APPROVAL_REQUIRED',
      };
    }

    const res = await authorizedFetch('/api/database/auth/users/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Destructive-Confirmation': challenge.challengeToken,
      },
      body: JSON.stringify({ userId }),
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
