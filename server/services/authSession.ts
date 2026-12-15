import type express from 'express';
import { createClient, type User } from '@supabase/supabase-js';
import { ensureUserBillingAccount, type AdminRoleRecord } from './billingStore.ts';
import { getSupabaseEnvFlags } from './supabaseService.ts';

let cachedUrl = '';
let cachedPublicKey = '';
let cachedClient: ReturnType<typeof createClient> | null = null;

function getAuthClient() {
  const { url } = getSupabaseEnvFlags();
  const publicKey = process.env.SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  if (!url || !publicKey) return null;

  if (!cachedClient || cachedUrl !== url || cachedPublicKey !== publicKey) {
    cachedUrl = url;
    cachedPublicKey = publicKey;
    cachedClient = createClient(url, publicKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
  }
  return cachedClient;
}

export function getBearerAccessToken(req: express.Request): string | null {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return null;
  const token = authorization.slice(7).trim();
  return token.length > 0 && token.length <= 8192 ? token : null;
}

export async function getAuthenticatedUser(req: express.Request): Promise<User | null> {
  const token = getBearerAccessToken(req);
  const client = getAuthClient();
  if (!token || !client) return null;

  try {
    const { data, error } = await client.auth.getUser(token);
    return error ? null : data.user;
  } catch {
    return null;
  }
}

export async function requireAuthenticatedUser(
  req: express.Request,
  res: express.Response
): Promise<User | null> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({
      error: 'Authentication required. Sign in with a verified Supabase session.',
      code: 'AUTH_REQUIRED',
    });
    return null;
  }
  return user;
}

export function isAdminRole(user: AdminRoleRecord | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.role === 'super_admin'));
}

export function isDatabaseAdmin(user: User): boolean {
  const metadata = user.app_metadata as { role?: unknown; roles?: unknown } | undefined;
  const roles = Array.isArray(metadata?.roles) ? metadata.roles : [];
  return metadata?.role === 'admin' || metadata?.role === 'super_admin' ||
    roles.includes('admin') || roles.includes('super_admin');
}

export async function requireAdminSession(
  req: express.Request,
  res: express.Response
): Promise<AdminRoleRecord | null> {
  const user = await requireAuthenticatedUser(req, res);
  if (!user) return null;
  if (!isDatabaseAdmin(user)) {
    res.status(403).json({
      error: 'Administrator privileges are required for database administration.',
      code: 'FORBIDDEN_ADMIN_ONLY',
    });
    return null;
  }

  const metadata = user.app_metadata as { role?: unknown; roles?: unknown } | undefined;
  const roles = Array.isArray(metadata?.roles) ? metadata.roles : [];
  const role = metadata?.role === 'super_admin' || roles.includes('super_admin') ? 'super_admin' : 'admin';
  return {
    userId: user.id,
    email: user.email ?? '',
    displayName: String(user.user_metadata?.display_name ?? user.user_metadata?.full_name ?? user.email ?? 'Administrator'),
    role,
    grantedBy: null,
    createdAt: user.created_at,
    updatedAt: user.updated_at ?? user.created_at,
  };
}

export async function resolveWorkspaceUser(
  req: express.Request,
  res: express.Response
): Promise<AdminRoleRecord | null> {
  const user = await requireAuthenticatedUser(req, res);
  if (!user) return null;
  const email = user.email?.trim().toLowerCase();
  if (!email) {
    res.status(403).json({ error: 'A verified email address is required.', code: 'EMAIL_REQUIRED' });
    return null;
  }
  const displayName = String(user.user_metadata?.display_name ?? user.user_metadata?.full_name ?? '');
  const account = ensureUserBillingAccount(email, displayName || undefined);
  return { ...account, role: 'user', grantedBy: null };
}
