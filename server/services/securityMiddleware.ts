import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { isServerlessRuntime } from '../config/runtime.ts';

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
  // Strip control characters or suspicious prompt injection boundary tokens if needed
  return input.slice(0, 50000);
}

export function assertSafeFilePath(filePath: string): boolean {
  if (typeof filePath !== 'string') return false;
  const normalized = filePath.replace(/\\/g, '/').trim();
  if (normalized.includes('..') || normalized.startsWith('/') || normalized.includes('//')) {
    return false;
  }
  return true;
}

const DESTRUCTIVE_CHALLENGE_TTL_MS = 2 * 60 * 1000;
const MAX_CHALLENGES = 500;

interface DestructiveChallengeEntry {
  userId: string;
  action: string;
  targetHash: string;
  expiresAt: number;
}

const globalChallengeStore = globalThis as typeof globalThis & {
  __pfDestructiveChallengeKey?: string;
  __pfDestructiveChallenges?: Map<string, DestructiveChallengeEntry>;
};

function getChallengeHmacKey(): string {
  const fromEnv =
    process.env['ENCRYPTION_SECRET']?.trim() || process.env['AUTH_SESSION_SECRET']?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (!globalChallengeStore.__pfDestructiveChallengeKey) {
    globalChallengeStore.__pfDestructiveChallengeKey = crypto.randomBytes(32).toString('hex');
  }
  return globalChallengeStore.__pfDestructiveChallengeKey;
}

function hashChallengeTarget(target: string): string {
  return crypto.createHash('sha256').update(target, 'utf8').digest('hex');
}

export function issueDestructiveChallenge(params: {
  userId: string;
  action: string;
  target: string;
}): { challengeToken: string; expiresAt: string } {
  const store = (globalChallengeStore.__pfDestructiveChallenges ??= new Map());
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt <= now) store.delete(key);
  }
  while (store.size >= MAX_CHALLENGES) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }

  const nonce = crypto.randomBytes(24).toString('hex');
  const targetHash = hashChallengeTarget(params.target);
  const expiresAt = now + DESTRUCTIVE_CHALLENGE_TTL_MS;

  store.set(nonce, {
    userId: params.userId,
    action: params.action,
    targetHash,
    expiresAt,
  });

  const payload = `${nonce}.${params.userId}.${params.action}.${targetHash}`;
  const sig = crypto.createHmac('sha256', getChallengeHmacKey()).update(payload).digest('base64url');
  return {
    challengeToken: `${nonce}.${sig}`,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function consumeDestructiveChallenge(params: {
  challengeToken: string | undefined;
  userId: string;
  action: string;
  target: string;
}): { ok: true } | { ok: false; reason: string } {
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

  if (entry.expiresAt <= Date.now()) {
    return { ok: false, reason: 'Destructive confirmation token has expired.' };
  }

  const expectedTargetHash = hashChallengeTarget(params.target);
  if (entry.action !== params.action || entry.targetHash !== expectedTargetHash) {
    return { ok: false, reason: 'Destructive confirmation token does not match requested operation.' };
  }

  const payload = `${nonce}.${params.userId}.${params.action}.${expectedTargetHash}`;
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

