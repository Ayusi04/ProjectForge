import crypto from 'node:crypto';
import type express from 'express';
import {
  getCanonicalAppUrl,
  isTrustedOrigin,
} from './config/runtime.ts';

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

interface SessionEntry {
  accessToken: string;
  user: GitHubOAuthSessionUser;
  ownerUserId: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, SessionEntry>;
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

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(ownerUserId: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    ownerUserId,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: true; ownerUserId: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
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

export function saveSessionToken(
  sessionId: string,
  accessToken: string,
  user: GitHubOAuthSessionUser,
  ownerUserId: string
): void {
  const now = Date.now();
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

export function getSessionEntry(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function getSessionEntryForUser(
  sessionId: string | undefined,
  ownerUserId: string
): { entry: SessionEntry | null; forbidden: boolean } {
  const entry = getSessionEntry(sessionId);
  if (!entry) return { entry: null, forbidden: false };
  if (entry.ownerUserId !== ownerUserId) {
    return { entry: null, forbidden: true };
  }
  return { entry, forbidden: false };
}

export function getSessionToken(sessionId: string | undefined): string | null {
  return getSessionEntry(sessionId)?.accessToken ?? null;
}

export function deleteSessionToken(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function deleteSessionTokensForUser(ownerUserId: string): void {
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
