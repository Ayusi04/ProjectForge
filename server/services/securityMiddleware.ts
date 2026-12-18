import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { isServerlessRuntime } from '../config/runtime.ts';
import { getSupabaseAdminClient, getSupabaseEnvFlags } from './supabaseService.ts';

export interface SecurityEventRecord {
  id: string;
  timestamp: string;
  eventType: 'unauthorized_admin_access' | 'rate_limit_exceeded' | 'invalid_signature' | 'quota_exceeded' | 'csrf_blocked' | 'path_traversal_blocked';
  userEmail: string | null;
  ip: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: string;
}

const SECURITY_EVENTS_FILE = path.resolve(process.cwd(), '.data', 'security-events.json');

const globalSecurity = globalThis as typeof globalThis & {
  __pfSecurityEvents?: SecurityEventRecord[];
  __pfIpRateLimits?: Map<string, { count: number; resetAt: number }>;
};

export function getSecurityEvents(): SecurityEventRecord[] {
  if (!globalSecurity.__pfSecurityEvents) {
    try {
      if (fs.existsSync(SECURITY_EVENTS_FILE)) {
        const raw = fs.readFileSync(SECURITY_EVENTS_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          globalSecurity.__pfSecurityEvents = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore
    }
    globalSecurity.__pfSecurityEvents = [];
  }
  return globalSecurity.__pfSecurityEvents;
}

export function logSecurityEvent(params: {
  eventType: SecurityEventRecord['eventType'];
  userEmail?: string | null;
  ip?: string;
  severity: SecurityEventRecord['severity'];
  details: string;
}) {
  const events = getSecurityEvents();
  const record: SecurityEventRecord = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    eventType: params.eventType,
    userEmail: params.userEmail ?? null,
    ip: params.ip ?? '127.0.0.1',
    severity: params.severity,
    details: params.details,
  };
  events.unshift(record);
  if (events.length > 500) events.length = 500;

  if (isServerlessRuntime()) {
    console.warn('[ProjectForge SecurityEvent]', JSON.stringify(record));
    return;
  }

  try {
    const dir = path.dirname(SECURITY_EVENTS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SECURITY_EVENTS_FILE, JSON.stringify(events, null, 2), 'utf8');
  } catch {
    // Ignore disk write errors
  }
}

/**
 * In-memory sliding window rate limiter middleware.
 */
export function createRateLimiter(options?: { windowMs?: number; maxRequests?: number }) {
  const windowMs = options?.windowMs ?? 60 * 1000; // 1 minute
  const maxRequests = options?.maxRequests ?? 150;

  if (!globalSecurity.__pfIpRateLimits) {
    globalSecurity.__pfIpRateLimits = new Map();
  }
  const limits = globalSecurity.__pfIpRateLimits;

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const now = Date.now();
    let record = limits.get(ip);

    if (!record || now > record.resetAt) {
      record = { count: 1, resetAt: now + windowMs };
      limits.set(ip, record);
      next();
      return;
    }

    record.count++;
    if (record.count > maxRequests) {
      logSecurityEvent({
        eventType: 'rate_limit_exceeded',
        ip,
        severity: 'medium',
        details: `Exceeded ${maxRequests} requests per ${windowMs / 1000}s on ${req.path}`,
      });
      res.status(429).json({
        error: 'Too many requests. Please slow down.',
        code: 'RATE_LIMIT_EXCEEDED',
      });
      return;
    }

    next();
  };
}

export function sanitizePromptInput(input: string): string {
  if (typeof input !== 'string') return '';
  return input.slice(0, 50000);
}

export const MAX_SAFE_FILE_PATH_LENGTH = 260;

export function assertSafeFilePath(filePath: string): boolean {
  if (typeof filePath !== 'string') return false;
  // Reject null bytes and ASCII control characters before any trimming/normalization
  if (/[\x00-\x1f\x7f]/.test(filePath)) return false;
  if (filePath.length > MAX_SAFE_FILE_PATH_LENGTH) return false;

  const trimmed = filePath.trim();
  if (!trimmed || trimmed.length > MAX_SAFE_FILE_PATH_LENGTH) return false;

  // Reject Windows drive-letter paths (e.g. C:\foo, C:/foo, D:bar)
  if (/^[a-zA-Z]:/.test(trimmed)) return false;

  // Reject protocol-like paths (e.g. file://..., http://..., data:..., javascript:...)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;

  // Reject absolute POSIX paths (/etc/passwd) and backslash-rooted or UNC paths (\foo, \\host\share)
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) return false;

  const slashNormalized = trimmed.replace(/\\/g, '/');

  // Reject double-slash paths and trailing slashes
  if (slashNormalized.includes('//') || slashNormalized.endsWith('/')) return false;

  const segments = slashNormalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
  }

  return true;
}

const DESTRUCTIVE_CHALLENGE_TTL_MS = 2 * 60 * 1000;
const MAX_CHALLENGES = 500;

export interface DestructiveChallengeEntry {
  nonce: string;
  userId: string;
  action: string;
  targetHash: string;
  expiresAtIso: string;
  consumedAtIso: string | null;
}

export interface DestructiveChallengeRepository {
  insertChallenge(entry: {
    nonce: string;
    userId: string;
    action: string;
    targetHash: string;
    expiresAtIso: string;
  }): Promise<void>;
  findChallenge(nonce: string): Promise<DestructiveChallengeEntry | null>;
  consumeChallengeAtomic(
    nonce: string,
    userId: string,
    nowIso: string
  ): Promise<DestructiveChallengeEntry | null>;
}

const globalChallengeStore = globalThis as typeof globalThis & {
  __pfDestructiveChallengeKey?: string;
  __pfDestructiveChallenges?: Map<
    string,
    { userId: string; action: string; targetHash: string; expiresAt: number }
  >;
  __pfDestructiveChallengeTestRepo?: DestructiveChallengeRepository | null;
};

export function setDestructiveChallengeRepoForTests(
  repo: DestructiveChallengeRepository | null
): void {
  globalChallengeStore.__pfDestructiveChallengeTestRepo = repo;
}

function getChallengeHmacKey(): string {
  const fromEnv =
    process.env['ENCRYPTION_SECRET']?.trim() || process.env['AUTH_SESSION_SECRET']?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;

  const serviceRole = process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim();
  if (serviceRole && serviceRole.length >= 16) {
    return crypto
      .createHmac('sha256', serviceRole)
      .update('pf:destructive_challenge_hmac:v1')
      .digest('hex');
  }

  if (!globalChallengeStore.__pfDestructiveChallengeKey) {
    globalChallengeStore.__pfDestructiveChallengeKey = crypto.randomBytes(32).toString('hex');
  }
  return globalChallengeStore.__pfDestructiveChallengeKey;
}

function hashChallengeTarget(target: string): string {
  return crypto.createHash('sha256').update(target, 'utf8').digest('hex');
}

function isSupabaseChallengeDbConfigured(): boolean {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}

const supabaseChallengeRepo: DestructiveChallengeRepository = {
  async insertChallenge({ nonce, userId, action, targetHash, expiresAtIso }) {
    const client = getSupabaseAdminClient();
    const nowIso = new Date().toISOString();
    await client.from('destructive_challenges').delete().lt('expires_at', nowIso);
    const { error } = await client.from('destructive_challenges').insert({
      nonce,
      user_id: userId,
      action,
      target_hash: targetHash,
      expires_at: expiresAtIso,
    });
    if (error) {
      throw Object.assign(
        new Error(`Failed to persist destructive confirmation challenge: ${error.message}`),
        { status: 500, code: 'CHALLENGE_DB_ERROR' }
      );
    }
  },

  async findChallenge(nonce) {
    const client = getSupabaseAdminClient();
    const { data, error } = await client
      .from('destructive_challenges')
      .select('nonce, user_id, action, target_hash, expires_at, consumed_at')
      .eq('nonce', nonce)
      .maybeSingle();
    if (error || !data) return null;
    return {
      nonce: String(data.nonce),
      userId: String(data.user_id),
      action: String(data.action),
      targetHash: String(data.target_hash),
      expiresAtIso: String(data.expires_at),
      consumedAtIso: data.consumed_at ? String(data.consumed_at) : null,
    };
  },

  async consumeChallengeAtomic(nonce, userId, nowIso) {
    const client = getSupabaseAdminClient();
    const { data, error } = await client
      .from('destructive_challenges')
      .update({ consumed_at: nowIso })
      .eq('nonce', nonce)
      .eq('user_id', userId)
      .is('consumed_at', null)
      .select('nonce, user_id, action, target_hash, expires_at, consumed_at')
      .maybeSingle();
    if (error || !data) return null;
    return {
      nonce: String(data.nonce),
      userId: String(data.user_id),
      action: String(data.action),
      targetHash: String(data.target_hash),
      expiresAtIso: String(data.expires_at),
      consumedAtIso: data.consumed_at ? String(data.consumed_at) : nowIso,
    };
  },
};

function getActiveChallengeRepo(): DestructiveChallengeRepository | null {
  if (globalChallengeStore.__pfDestructiveChallengeTestRepo) {
    return globalChallengeStore.__pfDestructiveChallengeTestRepo;
  }
  return isSupabaseChallengeDbConfigured() ? supabaseChallengeRepo : null;
}

export async function issueDestructiveChallenge(params: {
  userId: string;
  action: string;
  target: string;
}): Promise<{ challengeToken: string; expiresAt: string }> {
  const now = Date.now();
  const nonce = crypto.randomBytes(24).toString('hex');
  const targetHash = hashChallengeTarget(params.target);
  const expiresAt = now + DESTRUCTIVE_CHALLENGE_TTL_MS;
  const expiresAtIso = new Date(expiresAt).toISOString();

  const repo = getActiveChallengeRepo();
  if (repo) {
    await repo.insertChallenge({
      nonce,
      userId: params.userId,
      action: params.action,
      targetHash,
      expiresAtIso,
    });
  } else {
    const store = (globalChallengeStore.__pfDestructiveChallenges ??= new Map());
    for (const [key, entry] of store.entries()) {
      if (entry.expiresAt <= now) store.delete(key);
    }
    while (store.size >= MAX_CHALLENGES) {
      const oldest = store.keys().next().value;
      if (!oldest) break;
      store.delete(oldest);
    }

    store.set(nonce, {
      userId: params.userId,
      action: params.action,
      targetHash,
      expiresAt,
    });
  }

  const payload = `${nonce}.${params.userId}.${params.action}.${targetHash}`;
  const sig = crypto.createHmac('sha256', getChallengeHmacKey()).update(payload).digest('base64url');
  return {
    challengeToken: `${nonce}.${sig}`,
    expiresAt: expiresAtIso,
  };
}

export async function consumeDestructiveChallenge(params: {
  challengeToken: string | undefined;
  userId: string;
  action: string;
  target: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!params.challengeToken || typeof params.challengeToken !== 'string') {
    return {
      ok: false,
      reason: 'Server-issued destructive action confirmation token is required.',
    };
  }

  const [nonce, sig] = params.challengeToken.trim().split('.');
  if (!nonce || !sig) {
    return { ok: false, reason: 'Malformed destructive confirmation token.' };
  }

  const repo = getActiveChallengeRepo();
  let matchedUserId: string;
  let matchedAction: string;
  let matchedTargetHash: string;
  let matchedExpiresAtMs: number;

  if (repo) {
    const existing = await repo.findChallenge(nonce);
    if (!existing || existing.consumedAtIso !== null) {
      return {
        ok: false,
        reason: 'Destructive confirmation challenge not found or already used.',
      };
    }

    if (existing.userId !== params.userId) {
      return {
        ok: false,
        reason: 'Destructive confirmation token belongs to a different user.',
      };
    }

    const consumed = await repo.consumeChallengeAtomic(
      nonce,
      params.userId,
      new Date().toISOString()
    );
    if (!consumed) {
      return {
        ok: false,
        reason: 'Destructive confirmation challenge not found or already used.',
      };
    }

    matchedUserId = consumed.userId;
    matchedAction = consumed.action;
    matchedTargetHash = consumed.targetHash;
    matchedExpiresAtMs = Date.parse(consumed.expiresAtIso);
  } else {
    const store = globalChallengeStore.__pfDestructiveChallenges;
    const entry = store?.get(nonce);
    if (!entry) {
      return { ok: false, reason: 'Destructive confirmation challenge not found or already used.' };
    }

    if (entry.userId !== params.userId) {
      return { ok: false, reason: 'Destructive confirmation token belongs to a different user.' };
    }

    // Consume single-use token
    store?.delete(nonce);

    matchedUserId = entry.userId;
    matchedAction = entry.action;
    matchedTargetHash = entry.targetHash;
    matchedExpiresAtMs = entry.expiresAt;
  }

  if (!Number.isFinite(matchedExpiresAtMs) || matchedExpiresAtMs <= Date.now()) {
    return { ok: false, reason: 'Destructive confirmation token has expired.' };
  }

  const expectedTargetHash = hashChallengeTarget(params.target);
  if (matchedAction !== params.action || matchedTargetHash !== expectedTargetHash) {
    return {
      ok: false,
      reason: 'Destructive confirmation token does not match requested operation.',
    };
  }

  const payload = `${nonce}.${matchedUserId}.${params.action}.${expectedTargetHash}`;
  const expectedSig = crypto
    .createHmac('sha256', getChallengeHmacKey())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: 'Invalid destructive confirmation signature.' };
  }

  return { ok: true };
}
