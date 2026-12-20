import type { RequestHandler } from 'express';

export const BILLING_MAINTENANCE_CODE = 'BILLING_MAINTENANCE';
export const BILLING_MAINTENANCE_RETRY_AFTER_SECONDS = 30;
export const BILLING_MAINTENANCE_MESSAGE =
  'Billing maintenance in progress. Please retry shortly.';

/**
 * Exact POST paths gated by BILLING_WRITE_QUIESCE=true.
 * NOTE: Scope preserved for Phase 3.1.15 C-1 remediation; additional mutation routes
 * identified in audit finding H-1 are intentionally tracked in a separate remediation.
 */
export const BILLING_WRITE_QUIESCE_EXACT_PATHS: ReadonlySet<string> = new Set([
  '/api/ai/chat',
  '/api/database/ai/generate',
  '/api/cloud/workspaces/start',
  '/api/deployments',
  '/api/billing/subscription/downgrade-free',
  '/api/billing/subscription/cancel',
  '/api/billing/subscription/renew',
  '/api/billing/checkout',
  '/api/billing/verify-payment',
  '/api/billing/webhooks/stripe',
  '/api/billing/webhooks/razorpay',
]);

/**
 * Parameterized POST paths gated by BILLING_WRITE_QUIESCE=true.
 */
export const BILLING_WRITE_QUIESCE_REGEX_PATHS: readonly RegExp[] = [
  /^\/api\/cloud\/workspaces\/[^/]+\/exec$/,
  /^\/api\/admin\/users\/[^/]+\/credits$/,
];

export interface BillingWriteQuiesceState {
  /** Always true on builds containing the Phase 3.1.15 gate middleware. */
  gateInstalled: true;
  /** True when BILLING_WRITE_QUIESCE is currently active on this instance. */
  active: boolean;
  /** Count of currently executing requests targeting gated routes on this instance. */
  inFlightCount: number;
}

export interface BillingWriteQuiesceManifest {
  method: 'POST';
  status: 503;
  code: typeof BILLING_MAINTENANCE_CODE;
  retryAfterSeconds: typeof BILLING_MAINTENANCE_RETRY_AFTER_SECONDS;
  exactPaths: string[];
  regexPatterns: string[];
}

export interface BillingWriteQuiesceOptions {
  /** Override enablement check (defaults to process.env['BILLING_WRITE_QUIESCE'] === 'true'). */
  isEnabled?: () => boolean;
}

export function isBillingWriteQuiesceEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env['BILLING_WRITE_QUIESCE'] === 'true';
}

/**
 * Normalizes request paths to match Express's default case-insensitive routing and
 * prevent trivial gate bypasses via trailing slashes, uppercase letters, or duplicate slashes.
 */
export function normalizeQuiescePath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, '/');
  const trimmed = collapsed.replace(/\/+$/, '') || '/';
  return trimmed.toLowerCase();
}

export function isBillingWriteQuiesceRoute(method: string, pathname: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  const normalized = normalizeQuiescePath(pathname);
  if (BILLING_WRITE_QUIESCE_EXACT_PATHS.has(normalized)) return true;
  return BILLING_WRITE_QUIESCE_REGEX_PATHS.some((pattern) => pattern.test(normalized));
}

export function getBillingWriteQuiesceManifest(): BillingWriteQuiesceManifest {
  return {
    method: 'POST',
    status: 503,
    code: BILLING_MAINTENANCE_CODE,
    retryAfterSeconds: BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
    exactPaths: Array.from(BILLING_WRITE_QUIESCE_EXACT_PATHS),
    regexPatterns: BILLING_WRITE_QUIESCE_REGEX_PATHS.map((re) => re.source),
  };
}

/**
 * Reusable billing write-quiesce middleware designed for both:
 * 1) Preliminary gate-only releases deployed in front of legacy billing handlers, and
 * 2) The atomic RPC build (server.ts), mounted BEFORE body parsers and route handlers.
 */
export function createBillingWriteQuiesceMiddleware(options?: BillingWriteQuiesceOptions): {
  middleware: RequestHandler;
  getState: () => BillingWriteQuiesceState;
} {
  const checkEnabled = options?.isEnabled ?? (() => isBillingWriteQuiesceEnabled());
  let inFlightCount = 0;

  const middleware: RequestHandler = (req, res, next) => {
    if (!isBillingWriteQuiesceRoute(req.method, req.path)) {
      next();
      return;
    }

    if (checkEnabled()) {
      res.setHeader('Retry-After', String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Billing-Maintenance', '1');
      res.status(503).json({
        ok: false,
        error: BILLING_MAINTENANCE_MESSAGE,
        code: BILLING_MAINTENANCE_CODE,
        retryAfterSeconds: BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
      });
      return;
    }

    inFlightCount += 1;
    let decremented = false;
    const release = () => {
      if (decremented) return;
      decremented = true;
      inFlightCount = Math.max(0, inFlightCount - 1);
    };
    res.once('finish', release);
    res.once('close', release);
    next();
  };

  return {
    middleware,
    getState: () => ({
      gateInstalled: true,
      active: checkEnabled(),
      inFlightCount,
    }),
  };
}
