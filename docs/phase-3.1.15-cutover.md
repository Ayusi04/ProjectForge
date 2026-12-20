# Phase 3.1.15 Cutover & Rollback Runbook (Option A — Hard Write-Quiesce)

> **Status**: Migration file created locally at `supabase/migrations/20261220_atomic_ai_credit_enforcement.sql`.
> It has **NOT** been executed against live Supabase and **NO** deployment has been triggered.

## Pre-Flight Checks (Before Maintenance Window)

1. Confirm live Supabase schema matches `20261214_billing_schema.sql` and `20261215_core_platform_schema.sql` (`credit_balances`, `credit_transactions`, `usage_records` column names/types and existing indexes).
2. Confirm roles `anon`, `authenticated`, and `service_role` exist.
3. Confirm `BILLING_WRITE_QUIESCE=false` is NOT stuck in target deployment env vars.

## Option A — Hard Write-Quiesce Cutover Sequence

This eliminates any concurrent overlap between legacy unconditional writes (`upsertCreditBalance`, `updateUsageRecord`) and new atomic RPC writes.

1. **Apply additive SQL migration** (`supabase/migrations/20261220_atomic_ai_credit_enforcement.sql`) in Supabase.
   - Safe with existing running instances (adds `ai_credit_reservations`, nullable `credit_transactions.idempotency_key`, and 8 new RPCs without altering existing columns, rows, or `credit_transactions.kind` CHECK values).
2. **Verify live Supabase security & RPCs** (disposable test user):
   - Confirm `anon` and `authenticated` JWTs receive `42501 permission denied` for `ai_credit_reservations` and all 8 RPCs.
   - Confirm `service_role` can execute `reserve_ai_credits`, `extend_ai_credit_reservation`, `settle_ai_usage`, `release_ai_credit_reservation`, `reap_expired_ai_reservations`, `adjust_user_credits`, `increment_cloud_usage`, and `assert_and_record_deployment`.
   - Run a two-connection concurrency check on `reserve_ai_credits` with `balance = 1` (expect exactly 1 success, 1 `INSUFFICIENT_CREDITS`).
   - Run a cross-user `request_id` collision check (expect `RESERVATION_OWNERSHIP_MISMATCH` with zero leaked debit).
   - Delete synthetic test records.
3. **Enable billing-mutation maintenance gate** on the running server:
   - Set `BILLING_WRITE_QUIESCE=true` (returns HTTP `503` with `Retry-After: 30` and `code: 'BILLING_MAINTENANCE'` on mutating AI, cloud execution, deployment, billing checkout/verify/subscription/webhook, and admin credit routes).
   - Stripe and Razorpay webhooks receive `503` and automatically retry after cutover.
4. **Drain old instances to zero active requests**:
   - Wait at least `max_request_duration` (recommended `90–120s`) and verify active request/stream count reaches `0`.
   - Confirm zero old instances remain running.
5. **Deploy & route 100% traffic to the new atomic RPC build** with `BILLING_WRITE_QUIESCE=true`.
   - Optionally tune `AI_CREDIT_RESERVATION_TTL_SECONDS` (default `600`, allowed range `60–1800`).
   - Do **NOT** enable any legacy fallback (new code fails closed on RPC error).
6. **Lift the maintenance gate** (`BILLING_WRITE_QUIESCE=false`) and execute post-deploy smoke checks.
   - Overlap between old unconditional writes and new atomic RPC writes is strictly `0`.

## Rollback Procedure (Zero Stranded Reservations / Zero Overlap)

Never roll back directly into live traffic while new instances are streaming.

1. **Enable the maintenance gate** (`BILLING_WRITE_QUIESCE=true`).
2. **Drain all new instances** until `0` active streams/requests remain.
3. **Release all remaining `'reserved'` holds** (all remaining rows now belong to dead/interrupted streams):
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
4. **Redeploy / route 100% traffic back to the prior build**.
5. **Lift the maintenance gate** (`BILLING_WRITE_QUIESCE=false`).
6. *(Optional DB teardown only after step 5 is stable and zero `'reserved'` rows exist)*: drop the 8 RPC functions, `public.ai_credit_reservations`, `idx_credit_tx_idempotency_key`, and `credit_transactions.idempotency_key`. Historical billing rows remain untouched.

## Gated Endpoints (When `BILLING_WRITE_QUIESCE=true`)

- `POST /api/ai/chat`
- `POST /api/database/ai/generate`
- `POST /api/cloud/workspaces/start`
- `POST /api/cloud/workspaces/:projectId/exec`
- `POST /api/deployments`
- `POST /api/billing/subscription/downgrade-free`
- `POST /api/billing/subscription/cancel`
- `POST /api/billing/subscription/renew`
- `POST /api/billing/checkout`
- `POST /api/billing/verify-payment`
- `POST /api/billing/webhooks/stripe`
- `POST /api/billing/webhooks/razorpay`
- `POST /api/admin/users/:userId/credits`
