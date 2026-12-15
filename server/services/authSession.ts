import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { isServerlessRuntime } from '../config/runtime.ts';
import {
  ensureUserBillingAccount,
  getBillingState,
  type AdminRoleRecord,
} from './billingStore.ts';

export const AUTH_SESSION_COOKIE = 'pf_user_session';

const globalAuth = globalThis as typeof globalThis & {
  __pfSessionSecret?: string;
  __pfSessionSecretWarned?: boolean;
};

function getSessionSecret(): string {
  const fromEnv = process.env['AUTH_SESSION_SECRET']?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (globalAuth.__pfSessionSecret) return globalAuth.__pfSessionSecret;

  if (isServerlessRuntime()) {
    if (!globalAuth.__pfSessionSecretWarned) {
      globalAuth.__pfSessionSecretWarned = true;
      console.warn(
        '[ProjectForge] AUTH_SESSION_SECRET is not set in serverless environment; using ephemeral per-instance signing key.'
      );
    }
    globalAuth.__pfSessionSecret = crypto.randomBytes(32).toString('hex');
    return globalAuth.__pfSessionSecret;
  }

  const dataDir = path.resolve(process.cwd(), '.data');
  const secretFile = path.join(dataDir, 'auth-secret.txt');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 32) {
        globalAuth.__pfSessionSecret = saved;
        return saved;
      }
    }
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    globalAuth.__pfSessionSecret = generated;
    return generated;
  } catch {
    globalAuth.__pfSessionSecret = crypto.randomBytes(32).toString('hex');
    return globalAuth.__pfSessionSecret;
  }
}

interface SessionPayload {
  userId: string;
  email: string;
  exp: number;
}

export function signUserSessionToken(userId: string, email: string): string {
  const payload: SessionPayload = {
    userId,
    email: email.toLowerCase(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUserSessionToken(token: string | undefined): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.email || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getAuthenticatedUser(req: express.Request): AdminRoleRecord | null {
  const token = req.cookies?.[AUTH_SESSION_COOKIE] as string | undefined;
  const payload = verifyUserSessionToken(token);
  if (!payload) return null;

  const state = getBillingState();
  const found = state.adminRoles.find(
    (r) => r.userId === payload.userId || r.email.toLowerCase() === payload.email.toLowerCase()
  );
  if (found) return found;
  return ensureUserBillingAccount(payload.email);
}

/**
 * Resolves the current authenticated user, or falls back to the workspace's
 * non-privileged default user for non-admin workspace usage metering when
 * a first-time browser preview hasn't yet signed the session cookie.
 * NEVER use this helper for admin routes.
 */
export function resolveWorkspaceUser(req: express.Request): AdminRoleRecord {
  const authed = getAuthenticatedUser(req);
  if (authed) return authed;
  return ensureUserBillingAccount('daniel@northstarlabs.dev', 'Daniel Vance');
}

export function isAdminRole(user: AdminRoleRecord | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.role === 'super_admin'));
}

export function requireAuthenticatedUser(
  req: express.Request,
  res: express.Response
): AdminRoleRecord | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({
      error: 'Authentication required. Sign in to access this endpoint.',
      code: 'AUTH_REQUIRED',
    });
    return null;
  }
  return user;
}

export function requireAdminSession(
  req: express.Request,
  res: express.Response
): AdminRoleRecord | null {
  const user = requireAuthenticatedUser(req, res);
  if (!user) return null;
  if (!isAdminRole(user)) {
    res.status(403).json({
      error: 'Administrator privileges required. Regular users cannot access admin controls.',
      code: 'FORBIDDEN_ADMIN_ONLY',
    });
    return null;
  }
  return user;
}
