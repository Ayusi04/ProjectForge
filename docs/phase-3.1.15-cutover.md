# Phase 3.1.15 Cutover & Rollback Runbook (C-1 + H-1 Complete Route Protection)

> **Status**:
> - Additive SQL migration created locally at `supabase/migrations/20261220_atomic_ai_credit_enforcement.sql`.
> - It has **NOT** been executed against live Supabase.
> - **NO** deployment, env-var change, or live DB change has been triggered.

## Critical Prerequisite (Why Naive Env-Var Toggling Is Unsafe — Audit Finding C-1)

**Setting `BILLING_WRITE_QUIESCE=true` CANNOT stop old application instances that do not contain the `createBillingWriteQuiesceMiddleware` middleware.**

If you set `BILLING_WRITE_QUIESCE=true` on a running ungated build, old instances continue serving legacy unconditional writes (`upsertCreditBalance`, `updateUsageRecord`, non-atomic increments) and can overlap with new atomic RPC writes during a rolling deploy.

To guarantee **zero overlap** between legacy billing writes and atomic RPC writes, operators **MUST** use either **Track A (Platform-Level Maintenance Routing — Recommended)** or **Track B (Preliminary Gate-Only Release)**.

## Indirect & Auth-Triggered Write Protection (Audit Finding H-1)

In addition to blocking all 21 direct HTTP mutation routes at the middleware/proxy layer, the application now enforces read-only behavior and defense-in-depth service guards while `BILLING_WRITE_QUIESCE=true`:

- **`requireAuth` / `ensureUserBillingAccount` (`server/middleware/authMiddleware.ts`, `server/services/billingStore.ts`)**: When `BILLING_WRITE_QUIESCE=true`, `requireAuth` routes through `resolveUserBillingAccountReadOnly`, and `ensureUserBillingAccount` delegates to it as well. Authenticated `GET` requests continue to authenticate and enforce RBAC without calling `upsertAdminRole`, `insertSubscription`, `insertCreditBalanceIfMissing`, or `insertOrGetUsageRecord`.
- **`getUserCreditBalance` (`server/services/creditService.ts`)**: Returns the stored balance (or a non-persisted zeroed snapshot if missing) during maintenance without initializing balances, executing monthly rollovers, or inserting `credit_transactions` ledger rows.
- **`getActiveSubscription` (`server/services/subscriptionService.ts`)**: Returns a non-persisted free-tier subscription view if none exists during maintenance without calling `insertSubscription` or `grantPlanCredits`.
- **`getOrCreateMonthlyUsage` (`server/services/usageService.ts`)**: Returns a non-persisted zeroed usage record if none exists during maintenance without calling `insertOrGetUsageRecord`.
- **Service-level defense-in-depth (`assertBillingWritesAllowed`)**: Mutation entry points across `creditService.ts`, `subscriptionService.ts`, `usageService.ts`, `adminService.ts`, `paymentService.ts`, and `invoiceService.ts` fail closed with `503 BILLING_MAINTENANCE` (including `Retry-After: 30`, `Cache-Control: no-store`, `X-Billing-Maintenance: 1`) if invoked directly or through alternate code paths while maintenance is enabled.
- **In-flight AI drain safety**: `settleAiUsageForRequest`, `releaseAiCreditReservationForRequest`, and `extendAiCreditReservationForRequest` intentionally remain unguarded at the service layer so requests already admitted *before* the gate flipped can cleanly settle or release their credit hold during drain, while no *new* request can pass the HTTP gate or call `reserveAiCreditsForRequest`.
- **Local project import error propagation (`server/services/workspaceService.ts`)**: `importLocalProjects` re-throws `BILLING_MAINTENANCE` errors rather than absorbing them into per-project failure lists.

---

## Pre-Flight Checks (Before Maintenance Window)

1. Confirm live Supabase schema matches `20261214_billing_schema.sql` and `20261215_core_platform_schema.sql`.
2. Confirm roles `anon`, `authenticated`, and `service_role` exist.
3. Confirm `BILLING_WRITE_QUIESCE` is unset or `false` on the target environment before starting.
4. Apply the additive SQL migration (`supabase/migrations/20261220_atomic_ai_credit_enforcement.sql`) in Supabase.
   - Safe with running old instances (adds `ai_credit_reservations`, nullable `credit_transactions.idempotency_key`, and 8 new RPCs without altering existing columns, rows, or `credit_transactions.kind` CHECK values).
5. Verify live Supabase security & RPCs with a disposable test user:
   - Confirm `anon` and `authenticated` JWTs receive `42501 permission denied` on `ai_credit_reservations` and all 8 RPCs.
   - Confirm `service_role` can execute all 8 RPCs.
   - Run two-connection concurrency checks on `reserve_ai_credits` (`balance = 1`) and cross-user `request_id` collision checks.
   - Delete synthetic test records.

---

## Track A — Platform-Level Maintenance Routing (Recommended)

Blocks billing and usage mutations **at ingress/CDN/reverse-proxy/edge** *before* traffic reaches any old application instance. Works on both Node/container deployments and serverless deployments (e.g., Vercel Edge/Routing rules).

1. **Enable the platform-level maintenance rule** (see `docs/billing-maintenance-proxy.example.conf` for an Nginx example, or apply equivalent edge/LB rules matching `getBillingWriteQuiesceManifest()`):
   - Return HTTP `503` with `Retry-After: 30`, `Cache-Control: no-store`, `X-Billing-Maintenance: 1`, and JSON body:
     `{"ok":false,"error":"Billing maintenance in progress. Please retry shortly.","code":"BILLING_MAINTENANCE","retryAfterSeconds":30}`.
   - Keep `GET /api/health` and read-only `GET` routes open.
   - **Important for old instances**: Old builds without H-1 read-only auth protection can still trigger `ensureUserBillingAccount` / rollover writes on `GET` traffic; if old instances have not yet received H-1, either briefly block authenticated non-health traffic at ingress during the drain step OR deploy via Track B Stage 1 first (which includes read-only auth/balance/sub/usage protection).
2. **Verify external blocking** (before draining or deploying):
   - Confirm `POST /api/ai/chat`, `POST /api/billing/checkout`, `POST /api/billing/webhooks/stripe`, `POST /api/projects`, `POST /api/usage/sync-metrics`, `POST /api/admin/payments/test/refund`, and `PATCH /api/admin/plans/pro` return `503` with `Retry-After: 30` and `code: 'BILLING_MAINTENANCE'` from the edge/proxy (even with case variations, duplicate slashes, or trailing slashes).
3. **Drain old instances to zero active requests**:
   - Wait at least `max_request_duration` (recommended `90–120s`) and confirm active request/stream count reaches `0`.
   - Confirm **zero** old instances remain serving traffic.
4. **Deploy & route 100% traffic to the new atomic RPC build** (keep platform maintenance rule ON).
   - Optionally configure `AI_CREDIT_RESERVATION_TTL_SECONDS` (default `600`, allowed range `60–1800`).
   - Do **NOT** enable any legacy billing fallback (new code fails closed on RPC error).
5. **Verify all serving instances report gate readiness**:
   - Query `GET /api/health` and verify every running instance returns `billingWriteQuiesceGate: true` and `inFlightBillingWrites: 0`.
6. **Lift the platform-level maintenance rule** and execute post-deploy smoke checks (including authenticated AI request, credit debit, project creation, usage sync, and idempotent retry check).
   - Overlap between old unconditional writes and new atomic RPC writes is strictly `0`.

---

## Track B — Preliminary Gate-Only Release (Two-Stage App Cutover)

Use this track when you cannot place a maintenance rule at the load balancer/edge layer.

### Stage 1 — Gate-Only Release (Legacy Billing Still Active)
1. Branch from the currently deployed **legacy** commit and add **only**:
   - `server/middleware/billingWriteQuiesce.ts` mounted before body parsers in `server.ts`
   - Read-only maintenance handling for `requireAuth`/`ensureUserBillingAccount`, `getUserCreditBalance`, `getActiveSubscription`, and `getOrCreateMonthlyUsage`
   - Defense-in-depth `assertBillingWritesAllowed` guards on billing/usage mutation services
   - Readiness fields on `GET /api/health` (`billingWriteQuiesceGate: true`, `billingWriteQuiesceActive`, `inFlightBillingWrites`)
   - Do **NOT** include any atomic RPC calls in Stage 1.
2. Deploy Stage 1 with `BILLING_WRITE_QUIESCE=false`.
3. **Hard Stop-Gate #1 (No Ungated Instances Left)**:
   - Wait until 100% of serving instances return `billingWriteQuiesceGate: true` on `GET /api/health` and confirm zero pre-gate instances remain active.
4. **Enable the gate on Stage 1**:
   - Set `BILLING_WRITE_QUIESCE=true` and confirm all Stage 1 instances report `billingWriteQuiesceActive: true`.
5. **Hard Stop-Gate #2 (Zero In-Flight Legacy Writes)**:
   - Wait at least `max_request_duration` (`90–120s`) and confirm **every** Stage 1 instance reports `inFlightBillingWrites: 0`.

### Stage 2 — Atomic RPC Release
6. Deploy the Phase 3.1.15 atomic RPC build with `BILLING_WRITE_QUIESCE=true`.
7. **Hard Stop-Gate #3 (Zero Stage 1 Instances Left)**:
   - Confirm 100% of traffic routes to Stage 2 instances and zero Stage 1 instances remain alive.
8. **Lift the gate**:
   - Set `BILLING_WRITE_QUIESCE=false`, confirm `billingWriteQuiesceActive: false`, and execute post-deploy smoke checks.
   - Overlap between Stage 1 legacy writes and Stage 2 atomic RPC writes is strictly `0`.

---

## Webhook Retry Considerations

- When maintenance blocking is active (either at the edge in Track A or via `createBillingWriteQuiesceMiddleware` in Track B), `POST /api/billing/webhooks/stripe` and `POST /api/billing/webhooks/razorpay` return:
  - HTTP `503`
  - `Retry-After: 30`
  - `Cache-Control: no-store`
  - `X-Billing-Maintenance: 1`
  - JSON body `{ ok: false, error: 'Billing maintenance in progress. Please retry shortly.', code: 'BILLING_MAINTENANCE', retryAfterSeconds: 30 }`
- The app-level middleware runs **before** `express.raw(...)`, so webhooks are rejected cleanly without mutating `billing_events`, `payments`, `subscriptions`, `credit_balances`, or `credit_transactions`.
- **Stripe**: Retries `5xx` responses with exponential backoff (up to ~3 days in live mode).
- **Razorpay**: Retries `5xx` responses with backoff (up to ~24 hours).
- Keep the maintenance window well under the shortest provider retry horizon (target `< 15 minutes`). After lifting maintenance, both providers replay missed events; idempotency keys (`billing_events.event_id` and `credit_transactions.idempotency_key`) prevent duplicate fulfillment.

---

## Rollback Procedure (Zero Stranded Reservations / Zero Overlap)

Never roll back directly into live traffic while atomic RPC instances are streaming.

1. **Block traffic** using Track A (platform-level `503` rule) or Track B (`BILLING_WRITE_QUIESCE=true` on all running instances).
2. **Drain all atomic RPC instances** until `inFlightBillingWrites: 0` on every instance and `0` active streams remain.
3. **Release all remaining `'reserved'` holds**:
   ```sql
   DO $$
   DECLARE
     v_row RECORD;
   BEGIN
     FOR v_row IN
       SELECT user_id, request_id
         FROM public.ai_credit_reservations
        WHERE status = 'reserved'
     LOOP
       PERFORM public.release_ai_credit_reservation(v_row.user_id, v_row.request_id, 'rollback_drain');
     END LOOP;
   END;
   $$;
   ```
   Confirm:
   ```sql
   SELECT COUNT(*) FROM public.ai_credit_reservations WHERE status = 'reserved'; -- must be 0
   ```
4. **Deploy / route 100% traffic to the prior build** (keep platform maintenance rule ON until old build is 100% live).
5. **Lift the maintenance block** and run smoke checks.
6. *(Optional DB teardown only after step 5 is stable and zero `'reserved'` rows exist)*: drop the 8 RPC functions, `public.ai_credit_reservations`, `idx_credit_tx_idempotency_key`, and `credit_transactions.idempotency_key`. Historical billing rows remain untouched.

---

## Gated Endpoints (Complete C-1 + H-1 Scope — 21 Rules)

Single source of truth: `server/middleware/billingWriteQuiesce.ts` (`BILLING_WRITE_QUIESCE_RULES` / `getBillingWriteQuiesceManifest()`).
Path matching normalizes query strings, duplicate slashes, trailing slashes, and ASCII case, and enforces exact HTTP method matching (`POST` or `PATCH`).

- `POST /api/ai/chat`
- `POST /api/database/ai/generate`
- `POST /api/cloud/workspaces/start`
- `POST /api/cloud/workspaces/:projectId/exec`
- `POST /api/deployments`
- `POST /api/projects`
- `POST /api/projects/import-local`
- `POST /api/usage/sync-metrics`
- `POST /api/usage/check-project`
- `POST /api/usage/record-deployment`
- `POST /api/billing/subscription/downgrade-free`
- `POST /api/billing/subscription/cancel`
- `POST /api/billing/subscription/renew`
- `POST /api/billing/checkout`
- `POST /api/billing/verify-payment`
- `POST /api/billing/webhooks/stripe`
- `POST /api/billing/webhooks/razorpay`
- `POST /api/admin/users/:userId/role`
- `POST /api/admin/users/:userId/credits`
- `PATCH /api/admin/plans/:planId`
- `POST /api/admin/payments/:paymentId/refund`
