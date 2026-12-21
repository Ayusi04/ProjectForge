import { AsyncLocalStorage } from 'node:async_hooks';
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
  /**
   * Conservative per-process in-flight drain count. Remains > 0 until BOTH
   * open gated HTTP responses AND all tracked server-side billing/usage
   * operations finish. Per-process in memory; cannot prove fleet-wide draining.
   */
  inFlightCount: number;
  /** Per-process count of currently open HTTP responses on gated routes. */
  httpInFlightCount: number;
  /** Per-process count of currently executing server-side billing/usage operations. */
  activeOperationCount: number;
}

export interface BillingOperationTracker {
  /**
   * Hold the drain counter open for a server-side billing/usage operation until
   * the returned idempotent release callback is invoked.
   */
  beginOperation(label?: string): () => void;
  /**
   * Execute an async server-side operation while holding the drain counter open
   * strictly until completion (resolve, reject, or abort).
   */
  track<T>(label: string, fn: () => Promise<T>): Promise<T>;
}

interface BillingAdmissionContext {
  admitted: true;
  operation: string;
  admittedAt: string;
  tracker: BillingOperationTracker;
}

const admissionStorage = new AsyncLocalStorage<BillingAdmissionContext>();

// Process-level tracker for admitted service operations or background billing writes
// invoked outside an Express request's middleware scope.
let standaloneOperationCount = 0;

const standaloneTracker: BillingOperationTracker = {
  beginOperation() {
    standaloneOperationCount += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      standaloneOperationCount = Math.max(0, standaloneOperationCount - 1);
    };
  },
  async track<T>(label: string, fn: () => Promise<T>): Promise<T> {
    const done = standaloneTracker.beginOperation(label);
    try {
      return await fn();
    } finally {
      done();
    }
  },
};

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

/**
 * Returns true when executing inside an operation/request that was already
 * validly admitted before billing maintenance became active.
 */
export function isBillingOperationAdmitted(): boolean {
  return Boolean(admissionStorage.getStore()?.admitted);
}

/**
 * Read-only fallback check for auth/balance/subscription/usage read helpers.
 * Enforces read-only behavior during maintenance for newly admitted reads,
 * without flipping an already-admitted multi-step mutation into synthetic
 * read-only snapshots mid-flight.
 */
export function shouldEnforceBillingReadOnly(
  env: Record<string, string | undefined> = process.env
): boolean {
  return isBillingWriteQuiesceEnabled(env) && !isBillingOperationAdmitted();
}

/**
 * Acquire an idempotent server-side operation hold on the current request's
 * drain tracker (or the process-level standalone tracker if called outside
 * middleware). Calling the returned callback more than once is a safe no-op.
 */
export function beginBillingOperation(label = 'billing_operation'): () => void {
  const ctx = admissionStorage.getStore();
  if (ctx) {
    return ctx.tracker.beginOperation(label);
  }
  return standaloneTracker.beginOperation(label);
}

/**
 * Track an async server-side billing/usage operation strictly until `finally`,
 * independent of HTTP response `close`/`finish` events.
 */
export async function trackBillingOperation<T>(
  label: string,
  fn: () => Promise<T>
): Promise<T> {
  const ctx = admissionStorage.getStore();
  if (ctx) {
    return ctx.tracker.track(label, fn);
  }
  return standaloneTracker.track(label, fn);
}

/**
 * Explicit admission boundary for multi-step billing/usage mutations (H-1A).
 *
 * - Evaluates maintenance state once at entry (rather than failing midway after
 *   external refunds, payment updates, subscription changes, or sandbox starts).
 * - Rejects newly admitted operations immediately with 503 BILLING_MAINTENANCE.
 * - Already-admitted operations complete cleanly to a consistent state while
 *   keeping the in-flight drain counter active until `finally`.
 * - Nested calls inherit the parent admission context without double counting.
 *
 * Note: Deploying a new immutable revision or enforcing ingress-level blocking
 * remains preferred over hot-toggling BILLING_WRITE_QUIESCE inside a live process.
 */
export async function withBillingWriteAdmission<T>(
  operation: string,
  fn: () => Promise<T>,
  isEnabledOverride?: () => boolean
): Promise<T> {
  const existing = admissionStorage.getStore();
  if (existing?.admitted) {
    return existing.tracker.track(operation, fn);
  }

  const maintenanceActive = isEnabledOverride
    ? isEnabledOverride()
    : isBillingWriteQuiesceEnabled();
  if (maintenanceActive) {
    throw createBillingMaintenanceError(operation);
  }

  const ctx: BillingAdmissionContext = {
    admitted: true,
    operation,
    admittedAt: new Date().toISOString(),
    tracker: standaloneTracker,
  };
  return admissionStorage.run(ctx, () => standaloneTracker.track(operation, fn));
}

export function getStandaloneBillingOperationCount(): number {
  return standaloneOperationCount;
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
 * Prevents newly admitted indirect or alternate code paths from mutating billing
 * state while BILLING_WRITE_QUIESCE=true is active, while allowing already-admitted
 * operations to complete consistently to avoid partial mutations (H-1A).
 */
export function assertBillingWritesAllowed(operation?: string): void {
  if (isBillingOperationAdmitted()) {
    return;
  }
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
 *
 * Drain semantics (H-1B):
 * - HTTP response completion (`finish`/`close`) decrements `httpInFlightCount` exactly once.
 * - Tracked server-side operations (`trackBillingOperation` / `beginBillingOperation`)
 *   hold the request's drain slot open even after an early client disconnect triggers `close`.
 * - `inFlightCount` only drops when BOTH HTTP response completion AND all tracked
 *   server-side operations for that request have completed (plus any standalone process ops).
 * - All counters are strictly per-process in memory and cannot prove fleet-wide draining.
 */
export function createBillingWriteQuiesceMiddleware(options?: BillingWriteQuiesceOptions): {
  middleware: RequestHandler;
  getState: () => BillingWriteQuiesceState;
} {
  const checkEnabled = options?.isEnabled ?? (() => isBillingWriteQuiesceEnabled());
  let activeRequestHolds = 0;
  let httpInFlightCount = 0;
  let requestOperationCount = 0;

  const middleware: RequestHandler = (req, res, next) => {
    if (!isBillingWriteQuiesceRoute(req.method, req.path)) {
      next();
      return;
    }

    if (checkEnabled()) {
      sendBillingMaintenanceResponse(res);
      return;
    }

    activeRequestHolds += 1;
    httpInFlightCount += 1;

    let httpOpen = true;
    let httpReleased = false;
    let pendingOps = 0;
    let holdActive = true;

    const syncRequestHold = () => {
      const shouldHold = httpOpen || pendingOps > 0;
      if (shouldHold && !holdActive) {
        holdActive = true;
        activeRequestHolds += 1;
      } else if (!shouldHold && holdActive) {
        holdActive = false;
        activeRequestHolds = Math.max(0, activeRequestHolds - 1);
      }
    };

    const releaseHttp = () => {
      if (httpReleased) return;
      httpReleased = true;
      httpOpen = false;
      httpInFlightCount = Math.max(0, httpInFlightCount - 1);
      syncRequestHold();
    };

    const tracker: BillingOperationTracker = {
      beginOperation() {
        pendingOps += 1;
        requestOperationCount += 1;
        syncRequestHold();
        let opReleased = false;
        return () => {
          if (opReleased) return;
          opReleased = true;
          pendingOps = Math.max(0, pendingOps - 1);
          requestOperationCount = Math.max(0, requestOperationCount - 1);
          syncRequestHold();
        };
      },
      async track<T>(label: string, fn: () => Promise<T>): Promise<T> {
        const done = tracker.beginOperation(label);
        try {
          return await fn();
        } finally {
          done();
        }
      },
    };

    res.once('finish', releaseHttp);
    res.once('close', releaseHttp);

    const ctx: BillingAdmissionContext = {
      admitted: true,
      operation: `${req.method.toUpperCase()} ${req.path}`,
      admittedAt: new Date().toISOString(),
      tracker,
    };

    admissionStorage.run(ctx, () => {
      next();
    });
  };

  return {
    middleware,
    getState: () => {
      const standalone = standaloneOperationCount;
      return {
        gateInstalled: true,
        active: checkEnabled(),
        inFlightCount: activeRequestHolds + standalone,
        httpInFlightCount,
        activeOperationCount: requestOperationCount + standalone,
      };
    },
  };
}
