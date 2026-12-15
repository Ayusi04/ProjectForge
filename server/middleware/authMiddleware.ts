import crypto from 'node:crypto';
import type express from 'express';
import {
  ensureUserBillingAccount,
  getBillingState,
  getConfiguredAdminEmails,
  type AdminRoleType,
} from '../services/billingStore.ts';
import { logSecurityEvent } from '../services/securityMiddleware.ts';
import { getSupabaseAdminClient, getSupabaseEnvFlags, getSupabasePgPool } from '../services/supabaseService.ts';

export interface VerifiedTokenClaims {
  userId: string;
  email: string;
  emailConfirmed: boolean;
  displayName?: string;
  exp?: number;
}

export interface AuthUser {
  userId: string;
  email: string;
  emailConfirmed: boolean;
  displayName: string;
  role: AdminRoleType;
  isAdmin: boolean;
  token: string;
}

export type TokenVerifier = (token: string) => Promise<VerifiedTokenClaims | null>;
export type RoleResolver = (claims: VerifiedTokenClaims) => Promise<AdminRoleType | null>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

const globalAuthSecurity = globalThis as typeof globalThis & {
  __pfRevokedTokens?: Map<string, number>;
};

const revokedTokens = (globalAuthSecurity.__pfRevokedTokens ??= new Map<string, number>());

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function pruneRevokedTokens(): void {
  const now = Date.now();
  for (const [digest, expiresAt] of revokedTokens.entries()) {
    if (expiresAt <= now) {
      revokedTokens.delete(digest);
    }
  }
}

export function revokeAccessToken(token: string, expSeconds?: number): void {
  if (!token) return;
  pruneRevokedTokens();
  const fallbackMs = Date.now() + 24 * 60 * 60 * 1000;
  const expiresAt = typeof expSeconds === 'number' && Number.isFinite(expSeconds)
    ? Math.max(Date.now() + 60_000, expSeconds * 1000)
    : fallbackMs;
  revokedTokens.set(hashToken(token), expiresAt);
}

export function isAccessTokenRevoked(token: string): boolean {
  pruneRevokedTokens();
  const expiresAt = revokedTokens.get(hashToken(token));
  return Boolean(expiresAt && expiresAt > Date.now());
}

export function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

export function decodeJwtExpirySeconds(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payloadRaw = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadRaw) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : null;
  } catch {
    return null;
  }
}

export async function verifySupabaseJwtToken(token: string): Promise<VerifiedTokenClaims | null> {
  const flags = getSupabaseEnvFlags();
  if (!flags.urlConfigured || !flags.serviceRoleConfigured) {
    throw Object.assign(
      new Error(
        'Authentication service is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server environment secrets.'
      ),
      { status: 503, code: 'SUPABASE_NOT_CONFIGURED' }
    );
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.auth.getUser(token);
  const user = data?.user;
  if (error || !user || !user.email) {
    return null;
  }

  const metaName =
    typeof user.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === 'string'
        ? user.user_metadata.name
        : undefined;

  return {
    userId: user.id,
    email: user.email.toLowerCase(),
    emailConfirmed: Boolean(user.email_confirmed_at),
    displayName: metaName,
    exp: decodeJwtExpirySeconds(token) ?? undefined,
  };
}

async function lookupRoleInDatabase(userId: string): Promise<AdminRoleType | null> {
  const { dbUrlConfigured } = getSupabaseEnvFlags();
  if (!dbUrlConfigured) return null;

  try {
    const pool = getSupabasePgPool();

    const profileRes = await pool.query<{ app_role: string }>(
      `SELECT app_role FROM public.user_profiles WHERE id = $1 LIMIT 1`,
      [userId]
    ).catch(() => null);

    const profileRole = profileRes?.rows[0]?.app_role;
    if (profileRole === 'super_admin' || profileRole === 'admin' || profileRole === 'user') {
      return profileRole;
    }

    const adminRes = await pool.query<{ role: string }>(
      `SELECT role FROM public.admin_roles WHERE user_id = $1 LIMIT 1`,
      [userId]
    ).catch(() => null);

    const adminRole = adminRes?.rows[0]?.role;
    if (adminRole === 'super_admin' || adminRole === 'admin' || adminRole === 'user') {
      return adminRole;
    }
  } catch {
    // Non-fatal fallback to billingStore/env check if optional DB tables are not yet migrated
  }

  return null;
}

export async function resolveServerUserRole(
  claims: VerifiedTokenClaims,
  customRoleResolver?: RoleResolver
): Promise<AdminRoleType> {
  if (customRoleResolver) {
    const custom = await customRoleResolver(claims);
    if (custom === 'super_admin' || custom === 'admin' || custom === 'user') {
      return custom;
    }
  }

  const dbRole = await lookupRoleInDatabase(claims.userId);
  if (dbRole && dbRole !== 'user') {
    return dbRole;
  }

  const state = getBillingState();
  const existing = state.adminRoles.find((r) => r.userId === claims.userId);
  if (existing && (existing.role === 'admin' || existing.role === 'super_admin')) {
    return existing.role;
  }

  if (claims.emailConfirmed && getConfiguredAdminEmails().has(claims.email.toLowerCase())) {
    return 'admin';
  }

  return dbRole ?? 'user';
}

export function isAdminAuthUser(user: AuthUser | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.role === 'super_admin'));
}

export function createAuthMiddlewares(options?: {
  verifyToken?: TokenVerifier;
  resolveUserRole?: RoleResolver;
}) {
  const verifyToken = options?.verifyToken ?? verifySupabaseJwtToken;
  const customRoleResolver = options?.resolveUserRole;

  const authenticateRequest = async (req: express.Request): Promise<AuthUser | null> => {
    const token = extractBearerToken(req);
    if (!token) {
      throw Object.assign(
        new Error('Authentication required. Provide a valid Bearer access token.'),
        { status: 401, code: 'AUTH_REQUIRED' }
      );
    }

    if (isAccessTokenRevoked(token)) {
      throw Object.assign(
        new Error('Session token has been revoked. Please sign in again.'),
        { status: 401, code: 'AUTH_TOKEN_REVOKED' }
      );
    }

    const jwtExp = decodeJwtExpirySeconds(token);
    if (jwtExp !== null && jwtExp * 1000 <= Date.now()) {
      throw Object.assign(
        new Error('Access token has expired. Refresh your session or sign in again.'),
        { status: 401, code: 'AUTH_TOKEN_EXPIRED' }
      );
    }

    const claims = await verifyToken(token);
    if (!claims || !claims.userId || !claims.email) {
      throw Object.assign(
        new Error('Invalid or expired authentication token.'),
        { status: 401, code: 'AUTH_INVALID_TOKEN' }
      );
    }

    if (typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now()) {
      throw Object.assign(
        new Error('Access token has expired. Refresh your session or sign in again.'),
        { status: 401, code: 'AUTH_TOKEN_EXPIRED' }
      );
    }

    const role = await resolveServerUserRole(claims, customRoleResolver);
    const account = ensureUserBillingAccount({
      userId: claims.userId,
      email: claims.email,
      displayName: claims.displayName,
      emailConfirmed: claims.emailConfirmed,
      resolvedRole: role,
    });

    const authUser: AuthUser = {
      userId: account.userId,
      email: account.email,
      emailConfirmed: claims.emailConfirmed,
      displayName: account.displayName,
      role: account.role,
      isAdmin: account.role === 'admin' || account.role === 'super_admin',
      token,
    };
    req.authUser = authUser;
    return authUser;
  };

  const requireAuth: express.RequestHandler = async (req, res, next) => {
    try {
      await authenticateRequest(req);
      next();
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 401).json({
        error: e.message || 'Authentication required.',
        code: e.code || 'AUTH_REQUIRED',
      });
    }
  };

  const requireAdmin: express.RequestHandler = async (req, res, next) => {
    try {
      const user = req.authUser ?? (await authenticateRequest(req));
      if (!user || !isAdminAuthUser(user)) {
        logSecurityEvent({
          eventType: 'unauthorized_admin_access',
          userEmail: user?.email ?? null,
          ip: req.ip || req.socket.remoteAddress || '127.0.0.1',
          severity: 'high',
          details: `Non-admin access attempt on ${req.method} ${req.originalUrl}`,
        });
        res.status(403).json({
          error: 'Administrator privileges required. Regular users cannot access admin controls.',
          code: 'FORBIDDEN_ADMIN_ONLY',
        });
        return;
      }
      next();
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 401).json({
        error: e.message || 'Authentication required.',
        code: e.code || 'AUTH_REQUIRED',
      });
    }
  };

  return {
    requireAuth,
    requireAdmin,
  };
}
