import crypto from 'node:crypto';
import type express from 'express';
import {
  getCanonicalAppUrl,
  isTrustedOrigin,
} from './config/runtime.ts';
import { decryptSecret, encryptSecret } from './services/cryptoService.ts';
import { getSupabaseAdminClient, getSupabaseEnvFlags } from './services/supabaseService.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface GitHubOAuthSessionUser {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

interface PendingStateEntry {
  nonceHash: string;
  ownerUserId: string;
  expiresAt: number;
}

export interface SessionEntry {
  accessToken: string;
  user: GitHubOAuthSessionUser;
  ownerUserId: string;
  expiresAt: number;
}

export interface OAuthPersistenceAdapter {
  insertOAuthState(record: {
    state: string;
    userId: string;
    nonceHash: string;
    expiresAtIso: string;
  }): Promise<void>;
  consumeOAuthStateRow(
    state: string,
    nowIso: string
  ): Promise<{ userId: string; nonceHash: string; expiresAt: string } | null>;
  upsertGitHubSession(params: {
    sessionIdHash: string;
    accessToken: string;
    user: GitHubOAuthSessionUser;
    ownerUserId: string;
    updatedAtIso: string;
  }): Promise<void>;
  findGitHubSessionByHash(sessionIdHash: string): Promise<{
    userId: string;
    githubLogin: string;
    avatarUrl: string | null;
    encryptedAccessToken: string;
  } | null>;
  clearGitHubSessionByHash(sessionIdHash: string): Promise<void>;
  clearGitHubSessionsForUser(ownerUserId: string): Promise<void>;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, SessionEntry>;
  __oauthTestAdapter?: OAuthPersistenceAdapter | null;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__oauthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(req?: express.Request): string {
  return getCanonicalAppUrl(req);
}

export function getExpectedOrigin(req?: express.Request): string {
  return new URL(getAppUrl(req)).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return isTrustedOrigin(originHeader);
}

export function getRedirectUri(callbackPath = '/auth/callback', req?: express.Request): string {
  return `${getAppUrl(req)}${callbackPath}`;
}

export function setOAuthPersistenceAdapterForTests(adapter: OAuthPersistenceAdapter | null): void {
  globalStore.__oauthTestAdapter = adapter;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function isSupabaseOAuthDbConfigured(): boolean {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}

function createSupabaseOAuthAdapter(): OAuthPersistenceAdapter {
  return {
    async insertOAuthState({ state, userId, nonceHash, expiresAtIso }) {
      const client = getSupabaseAdminClient();
      const nowIso = new Date().toISOString();
      // Opportunistically clean expired states
      await client.from('oauth_states').delete().lt('expires_at', nowIso);

      const { error } = await client.from('oauth_states').insert({
        state,
        user_id: userId,
        provider: 'github',
        nonce_hash: nonceHash,
        expires_at: expiresAtIso,
      });
      if (error) {
        throw Object.assign(new Error(`Failed to persist OAuth state: ${error.message}`), {
          status: 500,
          code: 'OAUTH_STATE_PERSIST_ERROR',
        });
      }
    },

    async consumeOAuthStateRow(state, nowIso) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('oauth_states')
        .update({ consumed_at: nowIso })
        .eq('state', state)
        .is('consumed_at', null)
        .gt('expires_at', nowIso)
        .select('user_id, nonce_hash, expires_at')
        .maybeSingle();

      if (error || !data || !data.user_id) {
        return null;
      }

      return {
        userId: String(data.user_id),
        nonceHash: String(data.nonce_hash),
        expiresAt: String(data.expires_at),
      };
    },

    async upsertGitHubSession({ sessionIdHash, accessToken, user, ownerUserId, updatedAtIso }) {
      const client = getSupabaseAdminClient();
      const encrypted = encryptSecret(accessToken, `github_token:${ownerUserId}`);

      const { data: existing, error: fetchErr } = await client
        .from('github_integrations')
        .select('id')
        .eq('user_id', ownerUserId)
        .is('project_id', null)
        .maybeSingle();

      if (fetchErr) {
        throw Object.assign(new Error(`Failed to read GitHub integration: ${fetchErr.message}`), {
          status: 500,
          code: 'GITHUB_SESSION_DB_ERROR',
        });
      }

      if (existing?.id) {
        const { error: updErr } = await client
          .from('github_integrations')
          .update({
            github_login: user.login,
            avatar_url: user.avatarUrl || null,
            encrypted_access_token: encrypted,
            session_id_hash: sessionIdHash,
            updated_at: updatedAtIso,
          })
          .eq('id', existing.id);
        if (updErr) {
          throw Object.assign(new Error(`Failed to update GitHub session: ${updErr.message}`), {
            status: 500,
            code: 'GITHUB_SESSION_DB_ERROR',
          });
        }
        return;
      }

      const { error: insErr } = await client.from('github_integrations').insert({
        user_id: ownerUserId,
        project_id: null,
        github_login: user.login,
        avatar_url: user.avatarUrl || null,
        encrypted_access_token: encrypted,
        session_id_hash: sessionIdHash,
      });

      if (insErr) {
        if (insErr.code === '23505') {
          const { error: retryErr } = await client
            .from('github_integrations')
            .update({
              github_login: user.login,
              avatar_url: user.avatarUrl || null,
              encrypted_access_token: encrypted,
              session_id_hash: sessionIdHash,
              updated_at: updatedAtIso,
            })
            .eq('user_id', ownerUserId)
            .is('project_id', null);
          if (!retryErr) return;
        }
        throw Object.assign(new Error(`Failed to save GitHub session: ${insErr.message}`), {
          status: 500,
          code: 'GITHUB_SESSION_DB_ERROR',
        });
      }
    },

    async findGitHubSessionByHash(sessionIdHash) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('github_integrations')
        .select('user_id, github_login, avatar_url, encrypted_access_token')
        .eq('session_id_hash', sessionIdHash)
        .is('project_id', null)
        .limit(1)
        .maybeSingle();

      if (error || !data) return null;
      return {
        userId: String(data.user_id),
        githubLogin: String(data.github_login),
        avatarUrl: typeof data.avatar_url === 'string' ? data.avatar_url : null,
        encryptedAccessToken: String(data.encrypted_access_token),
      };
    },

    async clearGitHubSessionByHash(sessionIdHash) {
      const client = getSupabaseAdminClient();
      await client
        .from('github_integrations')
        .update({ session_id_hash: null })
        .eq('session_id_hash', sessionIdHash)
        .is('project_id', null);
    },

    async clearGitHubSessionsForUser(ownerUserId) {
      const client = getSupabaseAdminClient();
      await client
        .from('github_integrations')
        .update({ session_id_hash: null })
        .eq('user_id', ownerUserId)
        .is('project_id', null);
    },
  };
}

const supabaseOAuthAdapter = createSupabaseOAuthAdapter();

function getActivePersistenceAdapter(): OAuthPersistenceAdapter | null {
  if (globalStore.__oauthTestAdapter) return globalStore.__oauthTestAdapter;
  return isSupabaseOAuthDbConfigured() ? supabaseOAuthAdapter : null;
}

export async function createOAuthState(
  ownerUserId: string
): Promise<{ state: string; nonce: string }> {
  const now = Date.now();
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const nonceHash = sha256Hex(nonce);

  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.insertOAuthState({
      state,
      userId: ownerUserId,
      nonceHash,
      expiresAtIso: new Date(now + STATE_TTL_MS).toISOString(),
    });
    return { state, nonce };
  }

  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  pendingStates.set(state, {
    nonceHash,
    ownerUserId,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export async function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): Promise<{ valid: true; ownerUserId: string } | { valid: false }> {
  if (!incomingState || !cookieNonce) return { valid: false };

  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    const row = await adapter.consumeOAuthStateRow(incomingState, new Date().toISOString());
    if (!row) return { valid: false };

    const expectedBuf = Buffer.from(row.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    const valid =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);
    if (!valid) return { valid: false };
    return { valid: true, ownerUserId: row.userId };
  }

  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!valid) return { valid: false };
  return { valid: true, ownerUserId: entry.ownerUserId };
}

export async function saveSessionToken(
  sessionId: string,
  accessToken: string,
  user: GitHubOAuthSessionUser,
  ownerUserId: string
): Promise<void> {
  const now = Date.now();
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.upsertGitHubSession({
      sessionIdHash: sha256Hex(sessionId),
      accessToken,
      user,
      ownerUserId,
      updatedAtIso: new Date(now).toISOString(),
    });
    return;
  }

  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user,
    ownerUserId,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export async function getSessionEntry(sessionId: string | undefined): Promise<SessionEntry | null> {
  if (!sessionId) return null;

  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    const row = await adapter.findGitHubSessionByHash(sha256Hex(sessionId));
    if (!row) return null;
    try {
      const accessToken = decryptSecret(row.encryptedAccessToken, `github_token:${row.userId}`);
      return {
        accessToken,
        user: {
          login: row.githubLogin,
          name: row.githubLogin,
          avatarUrl: row.avatarUrl || '',
          htmlUrl: `https://github.com/${row.githubLogin}`,
        },
        ownerUserId: row.userId,
        expiresAt: Date.now() + SESSION_TTL_MS,
      };
    } catch {
      return null;
    }
  }

  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export async function getSessionEntryForUser(
  sessionId: string | undefined,
  ownerUserId: string
): Promise<{ entry: SessionEntry | null; forbidden: boolean }> {
  if (!sessionId) return { entry: null, forbidden: false };

  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    const row = await adapter.findGitHubSessionByHash(sha256Hex(sessionId));
    if (!row) return { entry: null, forbidden: false };
    if (row.userId !== ownerUserId) {
      return { entry: null, forbidden: true };
    }
    try {
      const accessToken = decryptSecret(row.encryptedAccessToken, `github_token:${row.userId}`);
      return {
        entry: {
          accessToken,
          user: {
            login: row.githubLogin,
            name: row.githubLogin,
            avatarUrl: row.avatarUrl || '',
            htmlUrl: `https://github.com/${row.githubLogin}`,
          },
          ownerUserId: row.userId,
          expiresAt: Date.now() + SESSION_TTL_MS,
        },
        forbidden: false,
      };
    } catch {
      return { entry: null, forbidden: false };
    }
  }

  const entry = await getSessionEntry(sessionId);
  if (!entry) return { entry: null, forbidden: false };
  if (entry.ownerUserId !== ownerUserId) {
    return { entry: null, forbidden: true };
  }
  return { entry, forbidden: false };
}

export async function getSessionToken(sessionId: string | undefined): Promise<string | null> {
  return (await getSessionEntry(sessionId))?.accessToken ?? null;
}

export async function deleteSessionToken(sessionId: string | undefined): Promise<void> {
  if (!sessionId) return;
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.clearGitHubSessionByHash(sha256Hex(sessionId));
    return;
  }
  sessions.delete(sessionId);
}

export async function deleteSessionTokensForUser(ownerUserId: string): Promise<void> {
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.clearGitHubSessionsForUser(ownerUserId);
    return;
  }
  for (const [sid, entry] of sessions.entries()) {
    if (entry.ownerUserId === ownerUserId) {
      sessions.delete(sid);
    }
  }
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GitHub OAuth Callback</title></head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
