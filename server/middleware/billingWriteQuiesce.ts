import type { RequestHandler, Response } from 'express';

export const BILLING_MAINTENANCE_CODE = 'BILLING_MAINTENANCE';
export const BILLING_MAINTENANCE_RETRY_AFTER_SECONDS = 30;
export const BILLING_MAINTENANCE_MESSAGE =
  'Billing maintenance in progress. Please retry shortly.';

export type BillingWriteQuiesceMethod = 'POST' | 'PATCH';

export interface BillingWriteQuiesceRule {
  method: BillingWriteQuiesceMethod;
  /** Canonical display route pattern, matching Express route declarations. */
  path: string;
  /** Lowercase normalized exact path when the route has no path parameters. */
  exactPath?: string;
  /** Regex matching normalized lowercase paths when the route is parameterized. */
  regex?: RegExp;
}

/**
 * Single authoritative route manifest for Phase 3.1.15 billing & usage mutation protection
 * (C-1 + H-1 complete direct mutation coverage).
 *
 * Keep docs/billing-maintenance-proxy.example.conf, docs/phase-3.1.15-cutover.md,
 * and automated parity tests synchronized with this list.
 */
export const BILLING_WRITE_QUIESCE_RULES: readonly BillingWriteQuiesceRule[] = [
  // AI credit reservation / settlement routes
  { method: 'POST', path: '/api/ai/chat', exactPath: '/api/ai/chat' },
  { method: 'POST', path: '/api/database/ai/generate', exactPath: '/api/database/ai/generate' },
  // Cloud workspace execution & usage routes
  { method: 'POST', path: '/api/cloud/workspaces/start', exactPath: '/api/cloud/workspaces/start' },
  {
    method: 'POST',
    path: '/api/cloud/workspaces/:projectId/exec',
    regex: /^\/api\/cloud\/workspaces\/[^/]+\/exec$/,
  },
  // Deployment & project creation routes (record deployment / project quota usage)
  { method: 'POST', path: '/api/deployments', exactPath: '/api/deployments' },
  { method: 'POST', path: '/api/projects', exactPath: '/api/projects' },
  { method: 'POST', path: '/api/projects/import-local', exactPath: '/api/projects/import-local' },
  // Usage metering routes
  { method: 'POST', path: '/api/usage/sync-metrics', exactPath: '/api/usage/sync-metrics' },
  { method: 'POST', path: '/api/usage/check-project', exactPath: '/api/usage/check-project' },
  { method: 'POST', path: '/api/usage/record-deployment', exactPath: '/api/usage/record-deployment' },
  // Subscription, checkout, verification & webhook routes
  {
    method: 'POST',
    path: '/api/billing/subscription/downgrade-free',
    exactPath: '/api/billing/subscription/downgrade-free',
  },
  {
    method: 'POST',
    path: '/api/billing/subscription/cancel',
    exactPath: '/api/billing/subscription/cancel',
  },
  {
    method: 'POST',
    path: '/api/billing/subscription/renew',
    exactPath: '/api/billing/subscription/renew',
  },
  { method: 'POST', path: '/api/billing/checkout', exactPath: '/api/billing/checkout' },
  { method: 'POST', path: '/api/billing/verify-payment', exactPath: '/api/billing/verify-payment' },
  { method: 'POST', path: '/api/billing/webhooks/stripe', exactPath: '/api/billing/webhooks/stripe' },
  {
    method: 'POST',
    path: '/api/billing/webhooks/razorpay',
    exactPath: '/api/billing/webhooks/razorpay',
  },
  // Admin billing, plan, refund & billing-DB role mutation routes
  {
    method: 'POST',
    path: '/api/admin/users/:userId/role',
    regex: /^\/api\/admin\/users\/[^/]+\/role$/,
  },
  {
    method: 'POST',
    path: '/api/admin/users/:userId/credits',
    regex: /^\/api\/admin\/users\/[^/]+\/credits$/,
  },
  {
    method: 'PATCH',
    path: '/api/admin/plans/:planId',
    regex: /^\/api\/admin\/plans\/[^/]+$/,
  },
  {
    method: 'POST',
    path: '/api/admin/payments/:paymentId/refund',
    regex: /^\/api\/admin\/payments\/[^/]+\/refund$/,
  },
];

/**
 * Exact POST paths derived from BILLING_WRITE_QUIESCE_RULES.
 */
export const BILLING_WRITE_QUIESCE_EXACT_PATHS: ReadonlySet<string> = new Set(
  BILLING_WRITE_QUIESCE_RULES.filter(
    (rule): rule is BillingWriteQuiesceRule & { exactPath: string } =>
      rule.method === 'POST' && Boolean(rule.exactPath)
  ).map((rule) => rule.exactPath)
);

/**
 * Parameterized regex patterns derived from BILLING_WRITE_QUIESCE_RULES.
 */
export const BILLING_WRITE_QUIESCE_REGEX_PATHS: readonly RegExp[] =
  BILLING_WRITE_QUIESCE_RULES.filter(
    (rule): rule is BillingWriteQuiesceRule & { regex: RegExp } => Boolean(rule.regex)
  ).map((rule) => rule.regex);

const EXACT_METHOD_PATH_KEYS: ReadonlySet<string> = new Set(
  BILLING_WRITE_QUIESCE_RULES.filter(
    (rule): rule is BillingWriteQuiesceRule & { exactPath: string } => Boolean(rule.exactPath)
  ).map((rule) => `${rule.method} ${rule.exactPath}`)
);

export interface BillingWriteQuiesceState {
  /** Always true on builds containing the Phase 3.1.15 gate middleware. */
  gateInstalled: true;
  /** True when BILLING_WRITE_QUIESCE is currently active on this instance. */
  active: boolean;
  /** Count of currently executing requests targeting gated routes on this instance. */
  inFlightCount: number;
}

export interface BillingWriteQuiesceManifestRule {
  method: BillingWriteQuiesceMethod;
  path: string;
  matchType: 'exact' | 'regex';
  regexPattern?: string;
}

export interface BillingWriteQuiesceManifest {
  methods: BillingWriteQuiesceMethod[];
  status: 503;
  code: typeof BILLING_MAINTENANCE_CODE;
  retryAfterSeconds: typeof BILLING_MAINTENANCE_RETRY_AFTER_SECONDS;
  rules: BillingWriteQuiesceManifestRule[];
  exactPaths: string[];
  regexPatterns: string[];
}

export interface BillingWriteQuiesceOptions {
  /** Override enablement check (defaults to process.env['BILLING_WRITE_QUIESCE'] === 'true'). */
  isEnabled?: () => boolean;
}

export interface BillingMaintenanceError extends Error {
  status: 503;
  code: typeof BILLING_MAINTENANCE_CODE;
  retryAfterSeconds: typeof BILLING_MAINTENANCE_RETRY_AFTER_SECONDS;
  operation?: string;
}

export function isBillingWriteQuiesceEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env['BILLING_WRITE_QUIESCE'] === 'true';
}

export function createBillingMaintenanceError(operation?: string): BillingMaintenanceError {
  const err = new Error(BILLING_MAINTENANCE_MESSAGE) as BillingMaintenanceError;
  err.status = 503;
  err.code = BILLING_MAINTENANCE_CODE;
  err.retryAfterSeconds = BILLING_MAINTENANCE_RETRY_AFTER_SECONDS;
  if (operation) {
    err.operation = operation;
  }
  return err;
}

export function isBillingMaintenanceError(err: unknown): err is BillingMaintenanceError {
  if (!err || typeof err !== 'object') return false;
  return (err as { code?: unknown }).code === BILLING_MAINTENANCE_CODE;
}

/**
 * Defense-in-depth guard for billing and usage service mutation entry points.
 * Prevents indirect or alternate code paths from mutating billing state while
 * BILLING_WRITE_QUIESCE=true is active.
 */
export function assertBillingWritesAllowed(operation?: string): void {
  if (isBillingWriteQuiesceEnabled()) {
    throw createBillingMaintenanceError(operation);
  }
}

export function sendBillingMaintenanceResponse(res: Response): void {
  res.setHeader('Retry-After', String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Billing-Maintenance', '1');
  res.status(503).json({
    ok: false,
    error: BILLING_MAINTENANCE_MESSAGE,
    code: BILLING_MAINTENANCE_CODE,
    retryAfterSeconds: BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
  });
}

/**
 * Normalizes request paths to match Express's default case-insensitive routing and
 * prevent trivial gate bypasses via query strings, trailing slashes, uppercase letters,
 * or duplicate slashes.
 */
export function normalizeQuiescePath(pathname: string): string {
  const withoutQuery = pathname.split('?')[0] ?? '/';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  const trimmed = collapsed.replace(/\/+$/, '') || '/';
  return trimmed.toLowerCase();
}

export function isBillingWriteQuiesceRoute(method: string, pathname: string): boolean {
  const upperMethod = method.toUpperCase();
  if (upperMethod !== 'POST' && upperMethod !== 'PATCH') return false;
  const normalized = normalizeQuiescePath(pathname);
  if (EXACT_METHOD_PATH_KEYS.has(`${upperMethod} ${normalized}`)) return true;
  return BILLING_WRITE_QUIESCE_RULES.some(
    (rule) => rule.method === upperMethod && Boolean(rule.regex && rule.regex.test(normalized))
  );
}

export function getBillingWriteQuiesceManifest(): BillingWriteQuiesceManifest {
  const methods = Array.from(new Set(BILLING_WRITE_QUIESCE_RULES.map((rule) => rule.method)));
  return {
    methods,
    status: 503,
    code: BILLING_MAINTENANCE_CODE,
    retryAfterSeconds: BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
    rules: BILLING_WRITE_QUIESCE_RULES.map((rule) =>
      rule.exactPath
        ? { method: rule.method, path: rule.path, matchType: 'exact' as const }
        : {
            method: rule.method,
            path: rule.path,
            matchType: 'regex' as const,
            regexPattern: rule.regex?.source,
          }
    ),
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
      sendBillingMaintenanceResponse(res);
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
