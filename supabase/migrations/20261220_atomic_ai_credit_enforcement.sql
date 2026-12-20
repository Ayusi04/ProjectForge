-- ProjectForge AI: Atomic AI Credit & Usage Enforcement (Additive Migration)
-- Phase 3.1.15
-- Preserves all existing tables, rows, RLS policies, and credit_transactions.kind CHECK values.
-- IMPORTANT: Do NOT run against live Supabase until pre-flight checks are complete
-- and the Option A hard write-quiesce cutover plan (docs/phase-3.1.15-cutover.md) is followed.

BEGIN;

-- ============================================================================
-- 1. Credit Reservations Table (server service_role only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_credit_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL CHECK (endpoint IN ('ai_chat', 'db_ai_generate', 'legacy')),
  period_key TEXT NOT NULL CHECK (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  provider_id TEXT NOT NULL CHECK (provider_id IN ('gemini', 'openai', 'anthropic')),
  model_id TEXT NOT NULL CHECK (model_id ~ '^[a-zA-Z0-9._:/-]{1,120}$'),
  reserved_credits INTEGER NOT NULL CHECK (reserved_credits >= 1 AND reserved_credits <= 20),
  settled_credits INTEGER CHECK (settled_credits IS NULL OR (settled_credits >= 0 AND settled_credits <= 20)),
  unbilled_shortfall INTEGER NOT NULL DEFAULT 0 CHECK (unbilled_shortfall >= 0 AND unbilled_shortfall <= 20),
  tokens_input INTEGER NOT NULL DEFAULT 0 CHECK (tokens_input >= 0),
  tokens_output INTEGER NOT NULL DEFAULT 0 CHECK (tokens_output >= 0),
  total_tokens INTEGER NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  usage_source TEXT CHECK (usage_source IS NULL OR usage_source IN ('provider', 'estimated')),
  status TEXT NOT NULL CHECK (status IN ('reserved', 'settled', 'released', 'expired')),
  was_late_settlement BOOLEAN NOT NULL DEFAULT FALSE,
  release_reason TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  CONSTRAINT chk_ai_res_settled_cost_range CHECK (
    (
      status = 'settled'
      AND settled_credits IS NOT NULL
      AND unbilled_shortfall IS NOT NULL
      AND settled_credits >= 0
      AND unbilled_shortfall >= 0
      AND (settled_credits::bigint + unbilled_shortfall::bigint) BETWEEN 1 AND 20
    )
    OR
    (
      status IN ('reserved', 'released', 'expired')
      AND settled_credits IS NULL
      AND unbilled_shortfall = 0
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_reservations_user_status_exp
  ON public.ai_credit_reservations(user_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_ai_reservations_active_exp
  ON public.ai_credit_reservations(expires_at)
  WHERE status = 'reserved';

ALTER TABLE public.ai_credit_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_credit_reservations_deny_client" ON public.ai_credit_reservations;
CREATE POLICY "ai_credit_reservations_deny_client"
  ON public.ai_credit_reservations FOR ALL
  USING (false)
  WITH CHECK (false);

-- ============================================================================
-- 2. Idempotency Key Column on Existing credit_transactions
--    (Preserves existing kind CHECK constraint and all historical rows)
-- ============================================================================

ALTER TABLE public.credit_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_tx_idempotency_key
  ON public.credit_transactions(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- ============================================================================
-- 3. RPC: reserve_ai_credits
--    Global lock order: credit_balances -> ai_credit_reservations
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reserve_ai_credits(
  p_user_id TEXT,
  p_request_id TEXT,
  p_endpoint TEXT,
  p_period_key TEXT,
  p_model_id TEXT,
  p_provider_id TEXT,
  p_reserve_amount INTEGER DEFAULT 1,
  p_ttl_seconds INTEGER DEFAULT 600
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_int_max CONSTANT BIGINT := 2147483647;
  v_bal public.credit_balances%ROWTYPE;
  v_existing public.ai_credit_reservations%ROWTYPE;
  v_reaped_credits BIGINT := 0;
  v_reaped_balance_big BIGINT;
  v_new_balance INTEGER;
  v_expires_at TIMESTAMPTZ;
  v_res_id UUID;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL OR NULLIF(btrim(p_request_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ARGUMENT');
  END IF;

  IF p_endpoint IS NULL OR p_endpoint NOT IN ('ai_chat', 'db_ai_generate', 'legacy') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ENDPOINT');
  END IF;

  IF p_period_key IS NULL OR p_period_key !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PERIOD_KEY');
  END IF;

  IF p_provider_id IS NULL OR p_provider_id NOT IN ('gemini', 'openai', 'anthropic') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PROVIDER_ID');
  END IF;

  IF p_model_id IS NULL OR p_model_id !~ '^[a-zA-Z0-9._:/-]{1,120}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MODEL_ID');
  END IF;

  IF p_reserve_amount IS NULL OR p_reserve_amount < 1 OR p_reserve_amount > 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_RESERVE_AMOUNT');
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 60 OR p_ttl_seconds > 1800 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TTL_SECONDS');
  END IF;

  -- Step 1: Lock credit_balances row FIRST (global lock order)
  SELECT * INTO v_bal FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BALANCE_NOT_INITIALIZED');
  END IF;

  -- Step 2: Fast idempotency & ownership check (handles same-user retries)
  SELECT * INTO v_existing FROM public.ai_credit_reservations WHERE request_id = p_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RETURN jsonb_build_object('ok', false, 'code', 'RESERVATION_OWNERSHIP_MISMATCH');
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'reservationId', v_existing.id,
      'requestId', v_existing.request_id,
      'reservedCredits', v_existing.reserved_credits,
      'status', v_existing.status,
      'expiresAt', v_existing.expires_at,
      'periodKey', v_existing.period_key,
      'inputTokens', v_existing.tokens_input,
      'outputTokens', v_existing.tokens_output,
      'totalTokens', v_existing.total_tokens,
      'creditsDeducted', COALESCE(v_existing.settled_credits, 0),
      'unbilledShortfall', v_existing.unbilled_shortfall,
      'usageSource', v_existing.usage_source,
      'balanceAfter', v_bal.balance
    );
  END IF;

  -- Step 3: Opportunistically reap expired 'reserved' holds for this user
  SELECT COALESCE(SUM(reserved_credits), 0)::bigint
    INTO v_reaped_credits
    FROM public.ai_credit_reservations
   WHERE user_id = p_user_id
     AND status = 'reserved'
     AND expires_at < v_now;

  v_reaped_balance_big := v_bal.balance::bigint + v_reaped_credits;
  IF v_reaped_balance_big > v_int_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INTEGER_OVERFLOW');
  END IF;

  IF v_reaped_credits > 0 THEN
    UPDATE public.ai_credit_reservations
       SET status = 'expired',
           release_reason = 'ttl_expired',
           released_at = v_now
     WHERE user_id = p_user_id
       AND status = 'reserved'
       AND expires_at < v_now;

    UPDATE public.credit_balances
       SET balance = v_reaped_balance_big::INTEGER,
           updated_at = v_now
     WHERE user_id = p_user_id;
  END IF;

  v_new_balance := v_reaped_balance_big::INTEGER;

  IF v_new_balance < p_reserve_amount THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INSUFFICIENT_CREDITS',
      'balance', v_new_balance,
      'monthlyAllowance', v_bal.monthly_allowance,
      'requiredCredits', p_reserve_amount,
      'reapedCredits', v_reaped_credits
    );
  END IF;

  -- Step 4: Sub-transaction rolls back debit automatically on concurrent cross-user request_id collision
  v_expires_at := v_now + make_interval(secs => p_ttl_seconds);
  BEGIN
    UPDATE public.credit_balances
       SET balance = v_new_balance - p_reserve_amount,
           updated_at = v_now
     WHERE user_id = p_user_id;

    INSERT INTO public.ai_credit_reservations (
      request_id, user_id, endpoint, period_key, provider_id, model_id,
      reserved_credits, status, expires_at, heartbeat_at, created_at
    )
    VALUES (
      p_request_id, p_user_id, p_endpoint, p_period_key, p_provider_id, p_model_id,
      p_reserve_amount, 'reserved', v_expires_at, v_now, v_now
    )
    RETURNING id INTO v_res_id;

    v_new_balance := v_new_balance - p_reserve_amount;
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_existing FROM public.ai_credit_reservations WHERE request_id = p_request_id;
    IF NOT FOUND OR v_existing.user_id IS DISTINCT FROM p_user_id THEN
      RETURN jsonb_build_object('ok', false, 'code', 'RESERVATION_OWNERSHIP_MISMATCH');
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'reservationId', v_existing.id,
      'requestId', v_existing.request_id,
      'reservedCredits', v_existing.reserved_credits,
      'status', v_existing.status,
      'expiresAt', v_existing.expires_at,
      'periodKey', v_existing.period_key,
      'inputTokens', v_existing.tokens_input,
      'outputTokens', v_existing.tokens_output,
      'totalTokens', v_existing.total_tokens,
      'creditsDeducted', COALESCE(v_existing.settled_credits, 0),
      'unbilledShortfall', v_existing.unbilled_shortfall,
      'usageSource', v_existing.usage_source,
      'balanceAfter', v_new_balance
    );
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'reservationId', v_res_id,
    'requestId', p_request_id,
    'reservedCredits', p_reserve_amount,
    'reapedCredits', v_reaped_credits,
    'status', 'reserved',
    'expiresAt', v_expires_at,
    'periodKey', p_period_key,
    'balanceBeforeReserve', v_reaped_balance_big::INTEGER,
    'balanceAfter', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_ai_credits(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_credits(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

-- ============================================================================
-- 4. RPC: extend_ai_credit_reservation (active stream heartbeat)
--    Global lock order: credit_balances -> ai_credit_reservations
-- ============================================================================

CREATE OR REPLACE FUNCTION public.extend_ai_credit_reservation(
  p_user_id TEXT,
  p_request_id TEXT,
  p_ttl_seconds INTEGER DEFAULT 600
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_res public.ai_credit_reservations%ROWTYPE;
  v_new_exp TIMESTAMPTZ;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL OR NULLIF(btrim(p_request_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'extended', false, 'code', 'INVALID_ARGUMENT');
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 60 OR p_ttl_seconds > 1800 THEN
    RETURN jsonb_build_object('ok', false, 'extended', false, 'code', 'INVALID_TTL_SECONDS');
  END IF;

  PERFORM 1 FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'extended', false, 'code', 'BALANCE_NOT_INITIALIZED');
  END IF;

  SELECT *
    INTO v_res
    FROM public.ai_credit_reservations
   WHERE request_id = p_request_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'extended', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;

  IF v_res.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'extended', false, 'code', 'RESERVATION_OWNERSHIP_MISMATCH');
  END IF;

  IF v_res.status <> 'reserved' OR v_res.expires_at < v_now THEN
    RETURN jsonb_build_object(
      'ok', false,
      'extended', false,
      'status', v_res.status,
      'code', 'RESERVATION_NOT_EXTENDABLE'
    );
  END IF;

  v_new_exp := v_now + make_interval(secs => p_ttl_seconds);
  UPDATE public.ai_credit_reservations
     SET expires_at = v_new_exp,
         heartbeat_at = v_now
   WHERE id = v_res.id;

  RETURN jsonb_build_object(
    'ok', true,
    'extended', true,
    'status', 'reserved',
    'expiresAt', v_new_exp
  );
END;
$$;

REVOKE ALL ON FUNCTION public.extend_ai_credit_reservation(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extend_ai_credit_reservation(TEXT, TEXT, INTEGER) TO service_role;

-- ============================================================================
-- 5. RPC: settle_ai_usage
--    Global lock order: credit_balances -> ai_credit_reservations -> usage_records -> credit_transactions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.settle_ai_usage(
  p_user_id TEXT,
  p_request_id TEXT,
  p_period_key TEXT,
  p_model_id TEXT,
  p_provider_id TEXT,
  p_input_tokens INTEGER,
  p_output_tokens INTEGER,
  p_total_tokens INTEGER,
  p_usage_source TEXT,
  p_credits_cost INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_int_max CONSTANT BIGINT := 2147483647;
  v_io_sum BIGINT;
  v_expected_cost INTEGER;
  v_bal public.credit_balances%ROWTYPE;
  v_res public.ai_credit_reservations%ROWTYPE;
  v_existing_tx public.credit_transactions%ROWTYPE;
  v_usage public.usage_records%ROWTYPE;
  v_effective_reserved INTEGER := 0;
  v_was_late BOOLEAN := FALSE;
  v_delta BIGINT;
  v_extra BIGINT := 0;
  v_refund BIGINT := 0;
  v_total_charged INTEGER := 0;
  v_shortfall INTEGER := 0;
  v_new_balance_big BIGINT;
  v_new_balance INTEGER;
  v_idem_key TEXT;
  v_tx_desc TEXT;
BEGIN
  -- 1. Strict NULL & value validation (zero silent coercion)
  IF NULLIF(btrim(p_user_id), '') IS NULL OR NULLIF(btrim(p_request_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ARGUMENT');
  END IF;
  IF p_input_tokens IS NULL OR p_input_tokens < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT_TOKENS');
  END IF;
  IF p_output_tokens IS NULL OR p_output_tokens < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OUTPUT_TOKENS');
  END IF;

  v_io_sum := p_input_tokens::bigint + p_output_tokens::bigint;
  IF p_total_tokens IS NULL OR p_total_tokens < 1 OR p_total_tokens::bigint < v_io_sum THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TOTAL_TOKENS');
  END IF;

  IF p_usage_source IS NULL OR p_usage_source NOT IN ('provider', 'estimated') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_USAGE_SOURCE');
  END IF;
  IF p_provider_id IS NULL OR p_provider_id NOT IN ('gemini', 'openai', 'anthropic') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PROVIDER_ID');
  END IF;
  IF p_model_id IS NULL OR p_model_id !~ '^[a-zA-Z0-9._:/-]{1,120}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MODEL_ID');
  END IF;
  IF p_credits_cost IS NULL OR p_credits_cost < 1 OR p_credits_cost > 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_CREDITS_COST');
  END IF;

  v_expected_cost := LEAST(20, GREATEST(1, CEIL(p_total_tokens / 500.0)::INTEGER));
  IF p_credits_cost <> v_expected_cost THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'CREDITS_COST_MISMATCH',
      'expectedCreditsCost', v_expected_cost
    );
  END IF;

  IF p_period_key IS NOT NULL AND p_period_key !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PERIOD_KEY');
  END IF;

  v_idem_key := 'ai:' || p_request_id;

  -- 2. Lock credit_balances FIRST (global lock order)
  SELECT * INTO v_bal FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BALANCE_NOT_INITIALIZED');
  END IF;

  -- 3. Lock reservation row & enforce ownership, provider, model, and period consistency
  SELECT * INTO v_res FROM public.ai_credit_reservations WHERE request_id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;
  IF v_res.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RESERVATION_OWNERSHIP_MISMATCH');
  END IF;
  IF v_res.provider_id IS DISTINCT FROM p_provider_id OR v_res.model_id IS DISTINCT FROM p_model_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RESERVATION_METADATA_MISMATCH');
  END IF;
  IF p_period_key IS NOT NULL AND p_period_key IS DISTINCT FROM v_res.period_key THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'RESERVATION_PERIOD_MISMATCH',
      'reservationPeriodKey', v_res.period_key
    );
  END IF;

  -- 4. Already-settled idempotent retry: require exact settlement payload + ledger consistency
  IF v_res.status = 'settled' THEN
    IF v_res.tokens_input IS DISTINCT FROM p_input_tokens
       OR v_res.tokens_output IS DISTINCT FROM p_output_tokens
       OR v_res.total_tokens IS DISTINCT FROM p_total_tokens
       OR v_res.usage_source IS DISTINCT FROM p_usage_source
       OR (COALESCE(v_res.settled_credits, 0)::bigint + v_res.unbilled_shortfall::bigint)
            IS DISTINCT FROM p_credits_cost::bigint THEN
      RETURN jsonb_build_object('ok', false, 'code', 'SETTLEMENT_PAYLOAD_MISMATCH');
    END IF;

    SELECT * INTO v_existing_tx FROM public.credit_transactions WHERE idempotency_key = v_idem_key;
    IF NOT FOUND
       OR v_existing_tx.user_id IS DISTINCT FROM p_user_id
       OR v_existing_tx.kind <> 'ai_usage'
       OR v_existing_tx.delta IS DISTINCT FROM -COALESCE(v_res.settled_credits, 0) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'LEDGER_IDEMPOTENCY_CONFLICT');
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'status', 'settled',
      'creditsDeducted', COALESCE(v_res.settled_credits, 0),
      'refundedCredits', 0,
      'unbilledShortfall', v_res.unbilled_shortfall,
      'wasLateSettlement', v_res.was_late_settlement,
      'inputTokens', v_res.tokens_input,
      'outputTokens', v_res.tokens_output,
      'totalTokens', v_res.total_tokens,
      'usageSource', COALESCE(v_res.usage_source, p_usage_source),
      'periodKey', v_res.period_key,
      'balanceAfter', v_bal.balance
    );
  END IF;

  -- 5. Pre-mutation ledger idempotency check: reject unexpected existing key with ZERO accounting changes
  SELECT * INTO v_existing_tx FROM public.credit_transactions WHERE idempotency_key = v_idem_key;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', CASE
        WHEN v_existing_tx.user_id IS DISTINCT FROM p_user_id THEN 'LEDGER_IDEMPOTENCY_OWNERSHIP_MISMATCH'
        ELSE 'LEDGER_IDEMPOTENCY_CONFLICT'
      END
    );
  END IF;

  -- 6. Overflow-safe balance calculation
  IF v_res.status = 'reserved' THEN
    v_effective_reserved := v_res.reserved_credits;
    v_was_late := FALSE;
  ELSE
    -- 'expired' or 'released' -> reserved credits were already refunded
    v_effective_reserved := 0;
    v_was_late := TRUE;
  END IF;

  v_delta := p_credits_cost::bigint - v_effective_reserved::bigint;
  IF v_delta > 0 THEN
    v_extra := LEAST(v_bal.balance::bigint, v_delta);
    v_new_balance_big := v_bal.balance::bigint - v_extra;
    v_total_charged := (v_effective_reserved::bigint + v_extra)::INTEGER;
    v_shortfall := (p_credits_cost::bigint - v_total_charged::bigint)::INTEGER;
  ELSE
    v_refund := ABS(v_delta);
    v_new_balance_big := v_bal.balance::bigint + v_refund;
    v_total_charged := p_credits_cost;
    v_shortfall := 0;
  END IF;

  IF v_new_balance_big < 0 OR v_new_balance_big > v_int_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INTEGER_OVERFLOW');
  END IF;
  v_new_balance := v_new_balance_big::INTEGER;

  -- 7. Ensure & lock usage_records strictly on v_res.period_key; guard INTEGER overflow BEFORE mutating
  INSERT INTO public.usage_records (user_id, period_key, ai_tokens, ai_generations, ai_provider_usage, updated_at)
  VALUES (p_user_id, v_res.period_key, 0, 0, '{}'::jsonb, v_now)
  ON CONFLICT (user_id, period_key) DO NOTHING;

  SELECT * INTO v_usage
    FROM public.usage_records
   WHERE user_id = p_user_id
     AND period_key = v_res.period_key
     FOR UPDATE;

  IF v_usage.ai_tokens::bigint + p_total_tokens::bigint > v_int_max
     OR v_usage.ai_generations::bigint + 1 > v_int_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'USAGE_COUNTER_OVERFLOW');
  END IF;

  -- 8. Atomic mutations (NO "ON CONFLICT DO NOTHING" on ledger insert!)
  UPDATE public.credit_balances
     SET balance = v_new_balance,
         updated_at = v_now
   WHERE user_id = p_user_id;

  UPDATE public.usage_records
     SET ai_tokens = ai_tokens + p_total_tokens,
         ai_generations = ai_generations + 1,
         ai_provider_usage = jsonb_set(
           COALESCE(ai_provider_usage, '{}'::jsonb),
           ARRAY[p_provider_id],
           jsonb_build_object(
             'tokens', COALESCE((ai_provider_usage -> p_provider_id ->> 'tokens')::bigint, 0) + p_total_tokens,
             'generations', COALESCE((ai_provider_usage -> p_provider_id ->> 'generations')::bigint, 0) + 1
           ),
           true
         ),
         updated_at = v_now
   WHERE id = v_usage.id;

  v_tx_desc := format(
    'AI generation via %s (%s%s tokens)%s%s',
    p_model_id,
    CASE WHEN p_usage_source = 'provider' THEN '' ELSE '~' END,
    p_total_tokens,
    CASE WHEN v_was_late THEN ' [late settlement]' ELSE '' END,
    CASE WHEN v_shortfall > 0 THEN format(' [shortfall: %s credits]', v_shortfall) ELSE '' END
  );

  INSERT INTO public.credit_transactions (
    user_id, delta, balance_after, kind, reference_id, description, idempotency_key, created_at
  )
  VALUES (
    p_user_id, -v_total_charged, v_new_balance, 'ai_usage', p_model_id, v_tx_desc, v_idem_key, v_now
  );

  UPDATE public.ai_credit_reservations
     SET status = 'settled',
         settled_credits = v_total_charged,
         unbilled_shortfall = v_shortfall,
         tokens_input = p_input_tokens,
         tokens_output = p_output_tokens,
         total_tokens = p_total_tokens,
         usage_source = p_usage_source,
         was_late_settlement = v_was_late,
         settled_at = v_now
   WHERE id = v_res.id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'status', 'settled',
    'creditsDeducted', v_total_charged,
    'refundedCredits', v_refund,
    'unbilledShortfall', v_shortfall,
    'wasLateSettlement', v_was_late,
    'inputTokens', p_input_tokens,
    'outputTokens', p_output_tokens,
    'totalTokens', p_total_tokens,
    'usageSource', p_usage_source,
    'periodKey', v_res.period_key,
    'balanceAfter', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_ai_usage(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_ai_usage(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, TEXT, INTEGER) TO service_role;

-- ============================================================================
-- 6. RPC: release_ai_credit_reservation
--    Global lock order: credit_balances -> ai_credit_reservations
-- ============================================================================

CREATE OR REPLACE FUNCTION public.release_ai_credit_reservation(
  p_user_id TEXT,
  p_request_id TEXT,
  p_reason TEXT DEFAULT 'zero_output'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_int_max CONSTANT BIGINT := 2147483647;
  v_bal public.credit_balances%ROWTYPE;
  v_res public.ai_credit_reservations%ROWTYPE;
  v_new_balance_big BIGINT;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL OR NULLIF(btrim(p_request_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'released', false, 'code', 'INVALID_ARGUMENT');
  END IF;

  SELECT * INTO v_bal FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'released', false, 'code', 'BALANCE_NOT_INITIALIZED');
  END IF;

  SELECT * INTO v_res FROM public.ai_credit_reservations WHERE request_id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'released', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;

  IF v_res.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'released', false, 'code', 'RESERVATION_OWNERSHIP_MISMATCH');
  END IF;

  IF v_res.status <> 'reserved' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'released', false,
      'status', v_res.status,
      'refundedCredits', 0,
      'balanceAfter', v_bal.balance
    );
  END IF;

  v_new_balance_big := v_bal.balance::bigint + v_res.reserved_credits::bigint;
  IF v_new_balance_big > v_int_max THEN
    RETURN jsonb_build_object('ok', false, 'released', false, 'code', 'INTEGER_OVERFLOW');
  END IF;

  UPDATE public.credit_balances
     SET balance = v_new_balance_big::INTEGER,
         updated_at = v_now
   WHERE user_id = p_user_id;

  UPDATE public.ai_credit_reservations
     SET status = 'released',
         release_reason = COALESCE(NULLIF(btrim(p_reason), ''), 'zero_output'),
         released_at = v_now
   WHERE id = v_res.id;

  RETURN jsonb_build_object(
    'ok', true,
    'released', true,
    'status', 'released',
    'refundedCredits', v_res.reserved_credits,
    'balanceAfter', v_new_balance_big::INTEGER
  );
END;
$$;

REVOKE ALL ON FUNCTION public.release_ai_credit_reservation(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_ai_credit_reservation(TEXT, TEXT, TEXT) TO service_role;

-- ============================================================================
-- 7. RPC: reap_expired_ai_reservations (deadlock-free batch reaper)
--    Global lock order: distinct user_id ASC -> credit_balances (SKIP LOCKED) -> ai_credit_reservations
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reap_expired_ai_reservations(p_limit INTEGER DEFAULT 100)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_int_max CONSTANT BIGINT := 2147483647;
  v_user_id TEXT;
  v_bal_val INTEGER;
  v_reaped_credits BIGINT;
  v_reaped_count INTEGER;
  v_total_reaped INTEGER := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'INVALID_LIMIT';
  END IF;

  FOR v_user_id IN
    SELECT DISTINCT r.user_id
      FROM public.ai_credit_reservations r
     WHERE r.status = 'reserved'
       AND r.expires_at < v_now
     ORDER BY r.user_id ASC
     LIMIT p_limit
  LOOP
    SELECT balance
      INTO v_bal_val
      FROM public.credit_balances
     WHERE user_id = v_user_id
       FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT COUNT(*), COALESCE(SUM(reserved_credits), 0)::bigint
      INTO v_reaped_count, v_reaped_credits
      FROM public.ai_credit_reservations
     WHERE user_id = v_user_id
       AND status = 'reserved'
       AND expires_at < v_now;

    IF v_reaped_count = 0 THEN
      CONTINUE;
    END IF;

    IF v_bal_val::bigint + v_reaped_credits > v_int_max THEN
      -- Skip overflowing user without blocking other users' expired holds
      CONTINUE;
    END IF;

    UPDATE public.ai_credit_reservations
       SET status = 'expired',
           release_reason = 'ttl_expired',
           released_at = v_now
     WHERE user_id = v_user_id
       AND status = 'reserved'
       AND expires_at < v_now;

    UPDATE public.credit_balances
       SET balance = (v_bal_val::bigint + v_reaped_credits)::INTEGER,
           updated_at = v_now
     WHERE user_id = v_user_id;

    v_total_reaped := v_total_reaped + v_reaped_count;
  END LOOP;

  RETURN v_total_reaped;
END;
$$;

REVOKE ALL ON FUNCTION public.reap_expired_ai_reservations(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reap_expired_ai_reservations(INTEGER) TO service_role;

-- ============================================================================
-- 8. RPC: adjust_user_credits (atomic grantPlanCredits + adminAdjustCredits)
--    Global lock order: advisory_xact_lock('credit_idem:' || key) -> credit_balances -> credit_transactions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.adjust_user_credits(
  p_user_id TEXT,
  p_mode TEXT,                   -- 'floor_grant' | 'delta'
  p_amount INTEGER,
  p_kind TEXT,                   -- 'plan_grant' | 'admin_adjustment' | 'refund_clawback'
  p_reference_id TEXT,
  p_description TEXT,
  p_monthly_allowance INTEGER DEFAULT NULL,
  p_period_key TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_int_max CONSTANT BIGINT := 2147483647;
  v_idem_key TEXT := NULLIF(btrim(p_idempotency_key), '');
  v_period TEXT := COALESCE(NULLIF(btrim(p_period_key), ''), to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM'));
  v_bal public.credit_balances%ROWTYPE;
  v_existing_tx public.credit_transactions%ROWTYPE;
  v_raw_balance BIGINT;
  v_next_balance INTEGER;
  v_next_allowance INTEGER;
  v_tx_delta INTEGER;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_USER_ID');
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('floor_grant', 'delta') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MODE');
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('plan_grant', 'admin_adjustment', 'refund_clawback') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_KIND');
  END IF;
  IF p_amount IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_AMOUNT');
  END IF;
  IF p_mode = 'floor_grant' AND p_amount < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_AMOUNT');
  END IF;
  IF p_mode = 'delta' AND p_amount = 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_AMOUNT');
  END IF;
  IF p_mode = 'floor_grant' AND p_kind <> 'plan_grant' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MODE_KIND_COMBINATION');
  END IF;
  IF p_idempotency_key IS NOT NULL AND v_idem_key IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_IDEMPOTENCY_KEY');
  END IF;
  IF v_idem_key IS NOT NULL AND v_idem_key LIKE 'ai:%' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RESERVED_IDEMPOTENCY_NAMESPACE');
  END IF;
  IF v_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PERIOD_KEY');
  END IF;
  IF p_monthly_allowance IS NOT NULL AND p_monthly_allowance < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ALLOWANCE');
  END IF;

  -- Step 1: Serialize concurrent calls sharing the same idempotency key BEFORE balance lock
  IF v_idem_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('credit_idem:' || v_idem_key, 0));

    SELECT *
      INTO v_existing_tx
      FROM public.credit_transactions
     WHERE idempotency_key = v_idem_key;

    IF FOUND THEN
      IF v_existing_tx.user_id IS DISTINCT FROM p_user_id THEN
        RETURN jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_KEY_OWNERSHIP_MISMATCH');
      END IF;

      SELECT * INTO v_bal FROM public.credit_balances WHERE user_id = p_user_id;
      RETURN jsonb_build_object(
        'ok', true,
        'idempotent', true,
        'balance', COALESCE(v_bal.balance, v_existing_tx.balance_after),
        'monthlyAllowance', COALESCE(v_bal.monthly_allowance, 0),
        'periodKey', COALESCE(v_bal.period_key, v_period),
        'updatedAt', COALESCE(v_bal.updated_at, v_existing_tx.created_at),
        'deltaApplied', v_existing_tx.delta
      );
    END IF;
  END IF;

  -- Step 2: Ensure row exists atomically, then lock credit_balances FOR UPDATE
  INSERT INTO public.credit_balances (user_id, balance, monthly_allowance, period_key, updated_at)
  VALUES (
    p_user_id,
    0,
    COALESCE(p_monthly_allowance, CASE WHEN p_mode = 'floor_grant' THEN p_amount ELSE 100 END),
    v_period,
    v_now
  )
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_bal FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;

  IF p_mode = 'floor_grant' THEN
    v_next_allowance := COALESCE(p_monthly_allowance, p_amount);
    v_next_balance := GREATEST(v_bal.balance, p_amount);
    v_tx_delta := p_amount;
  ELSE
    v_next_allowance := COALESCE(p_monthly_allowance, v_bal.monthly_allowance);
    v_raw_balance := v_bal.balance::bigint + p_amount::bigint;
    IF v_raw_balance > v_int_max THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INTEGER_OVERFLOW');
    END IF;
    v_next_balance := GREATEST(0, v_raw_balance)::INTEGER;
    v_tx_delta := v_next_balance - v_bal.balance;
  END IF;

  UPDATE public.credit_balances
     SET balance = v_next_balance,
         monthly_allowance = v_next_allowance,
         period_key = v_period,
         updated_at = v_now
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (
    user_id, delta, balance_after, kind, reference_id, description, idempotency_key, created_at
  )
  VALUES (
    p_user_id,
    v_tx_delta,
    v_next_balance,
    p_kind,
    p_reference_id,
    COALESCE(NULLIF(btrim(p_description), ''), p_kind),
    v_idem_key,
    v_now
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'balance', v_next_balance,
    'monthlyAllowance', v_next_allowance,
    'periodKey', v_period,
    'updatedAt', v_now,
    'deltaApplied', v_tx_delta
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_user_credits(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_user_credits(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) TO service_role;

-- ============================================================================
-- 9. RPC: increment_cloud_usage (strict NULL/NaN/negative/overflow guards)
--    Global lock order: usage_records
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_cloud_usage(
  p_user_id TEXT,
  p_period_key TEXT,
  p_minutes_delta NUMERIC,
  p_hours_delta NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_num_max CONSTANT NUMERIC := 99999999.99;
  v_mins NUMERIC(10, 2) := 0;
  v_hrs NUMERIC(10, 2) := 0;
  v_row public.usage_records%ROWTYPE;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_USER_ID');
  END IF;
  IF p_period_key IS NULL OR p_period_key !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PERIOD_KEY');
  END IF;
  IF p_minutes_delta IS NULL
     OR p_hours_delta IS NULL
     OR p_minutes_delta = 'NaN'::numeric
     OR p_hours_delta = 'NaN'::numeric
     OR p_minutes_delta < 0
     OR p_hours_delta < 0
     OR p_minutes_delta > v_num_max
     OR p_hours_delta > v_num_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_CLOUD_USAGE_DELTA');
  END IF;

  -- Zero usage deltas must not create artificial usage or mutate rows
  IF p_minutes_delta = 0 AND p_hours_delta = 0 THEN
    SELECT *
      INTO v_row
      FROM public.usage_records
     WHERE user_id = p_user_id
       AND period_key = p_period_key;

    RETURN jsonb_build_object(
      'ok', true,
      'updated', false,
      'id', v_row.id,
      'userId', p_user_id,
      'periodKey', p_period_key,
      'cloudExecutionMinutes', COALESCE(v_row.cloud_execution_minutes, 0),
      'workspaceHours', COALESCE(v_row.workspace_hours, 0)
    );
  END IF;

  IF p_minutes_delta > 0 THEN
    v_mins := GREATEST(0.10, round(p_minutes_delta::numeric, 2));
    v_hrs := CASE
      WHEN p_hours_delta > 0 THEN round(p_hours_delta::numeric, 2)
      ELSE round((v_mins / 60.0)::numeric, 2)
    END;
  ELSE
    v_mins := 0;
    v_hrs := round(p_hours_delta::numeric, 2);
  END IF;

  INSERT INTO public.usage_records (
    user_id, period_key, cloud_execution_minutes, workspace_hours, updated_at
  )
  VALUES (p_user_id, p_period_key, 0, 0, v_now)
  ON CONFLICT (user_id, period_key) DO NOTHING;

  SELECT *
    INTO v_row
    FROM public.usage_records
   WHERE user_id = p_user_id
     AND period_key = p_period_key
     FOR UPDATE;

  IF (v_row.cloud_execution_minutes + v_mins) > v_num_max
     OR (v_row.workspace_hours + v_hrs) > v_num_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NUMERIC_OVERFLOW');
  END IF;

  UPDATE public.usage_records
     SET cloud_execution_minutes = round((cloud_execution_minutes + v_mins)::numeric, 2),
         workspace_hours = round((workspace_hours + v_hrs)::numeric, 2),
         updated_at = v_now
   WHERE id = v_row.id
   RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'updated', true,
    'id', v_row.id,
    'userId', v_row.user_id,
    'periodKey', v_row.period_key,
    'cloudExecutionMinutes', v_row.cloud_execution_minutes,
    'workspaceHours', v_row.workspace_hours,
    'updatedAt', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.increment_cloud_usage(TEXT, TEXT, NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_cloud_usage(TEXT, TEXT, NUMERIC, NUMERIC) TO service_role;

-- ============================================================================
-- 10. RPC: assert_and_record_deployment
--     Global lock order: usage_records
-- ============================================================================

CREATE OR REPLACE FUNCTION public.assert_and_record_deployment(
  p_user_id TEXT,
  p_period_key TEXT,
  p_max_deployments INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_int_max CONSTANT BIGINT := 2147483647;
  v_row public.usage_records%ROWTYPE;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_USER_ID');
  END IF;
  IF p_period_key IS NULL OR p_period_key !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PERIOD_KEY');
  END IF;
  IF p_max_deployments IS NULL OR p_max_deployments < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MAX_DEPLOYMENTS');
  END IF;

  INSERT INTO public.usage_records (user_id, period_key, deployments_count, updated_at)
  VALUES (p_user_id, p_period_key, 0, v_now)
  ON CONFLICT (user_id, period_key) DO NOTHING;

  SELECT *
    INTO v_row
    FROM public.usage_records
   WHERE user_id = p_user_id
     AND period_key = p_period_key
     FOR UPDATE;

  IF v_row.deployments_count >= p_max_deployments THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DEPLOYMENT_LIMIT_EXCEEDED',
      'deploymentsCount', v_row.deployments_count,
      'maxDeployments', p_max_deployments
    );
  END IF;

  IF v_row.deployments_count::bigint + 1 > v_int_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INTEGER_OVERFLOW');
  END IF;

  UPDATE public.usage_records
     SET deployments_count = deployments_count + 1,
         updated_at = v_now
   WHERE id = v_row.id
   RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'userId', v_row.user_id,
    'periodKey', v_row.period_key,
    'deploymentsCount', v_row.deployments_count,
    'updatedAt', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assert_and_record_deployment(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_and_record_deployment(TEXT, TEXT, INTEGER) TO service_role;

COMMIT;
