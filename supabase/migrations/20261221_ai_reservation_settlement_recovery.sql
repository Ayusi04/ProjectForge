-- ProjectForge AI: AI Reservation Settlement Failure Recovery (Additive Local Migration)
-- Phase 3.1.15 — H-2 Round 1
-- Prepares 'settlement_pending' state, usage persistence for uncertain settlements,
-- and deterministic reconciliation without altering completed H-1 behavior.
-- IMPORTANT: Local migration file only. Do NOT run against live Supabase during Round 1.

BEGIN;

-- ============================================================================
-- 1. Extend ai_credit_reservations for settlement_pending recovery tracking
-- ============================================================================

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'ai_credit_reservations'
       AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) ILIKE '%status%'
       AND c.conname <> 'chk_ai_res_settled_cost_range'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_credit_reservations DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
  END LOOP;
END;
$$;

ALTER TABLE public.ai_credit_reservations
  DROP CONSTRAINT IF EXISTS chk_ai_res_settled_cost_range;

ALTER TABLE public.ai_credit_reservations
  ADD CONSTRAINT ai_credit_reservations_status_check
  CHECK (status IN ('reserved', 'settlement_pending', 'settled', 'released', 'expired'));

ALTER TABLE public.ai_credit_reservations
  ADD CONSTRAINT chk_ai_res_settled_cost_range CHECK (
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
      status IN ('reserved', 'settlement_pending', 'released', 'expired')
      AND settled_credits IS NULL
      AND unbilled_shortfall = 0
    )
  );

ALTER TABLE public.ai_credit_reservations
  ADD COLUMN IF NOT EXISTS settlement_error TEXT,
  ADD COLUMN IF NOT EXISTS settlement_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_settlement_attempt_at TIMESTAMPTZ;

ALTER TABLE public.ai_credit_reservations
  DROP CONSTRAINT IF EXISTS chk_ai_res_settlement_attempts_nonneg;

ALTER TABLE public.ai_credit_reservations
  ADD CONSTRAINT chk_ai_res_settlement_attempts_nonneg
  CHECK (settlement_attempts >= 0);

CREATE INDEX IF NOT EXISTS idx_ai_reservations_settlement_pending
  ON public.ai_credit_reservations(user_id, last_settlement_attempt_at, created_at)
  WHERE status = 'settlement_pending';

-- ============================================================================
-- 2. RPC: mark_ai_reservation_settlement_pending
--    Preserves the held reservation out of credit_balances and immune to TTL expiry
--    when settle_ai_usage fails after provider tokens were consumed.
--    Global lock order: credit_balances -> ai_credit_reservations
-- ============================================================================

CREATE OR REPLACE FUNCTION public.mark_ai_reservation_settlement_pending(
  p_user_id TEXT,
  p_request_id TEXT,
  p_model_id TEXT,
  p_provider_id TEXT,
  p_input_tokens INTEGER,
  p_output_tokens INTEGER,
  p_total_tokens INTEGER,
  p_usage_source TEXT,
  p_error_message TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_io_sum BIGINT;
  v_res public.ai_credit_reservations%ROWTYPE;
  v_safe_err TEXT;
BEGIN
  IF NULLIF(btrim(p_user_id), '') IS NULL OR NULLIF(btrim(p_request_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_ARGUMENT');
  END IF;
  IF p_input_tokens IS NULL OR p_input_tokens < 0 THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_INPUT_TOKENS');
  END IF;
  IF p_output_tokens IS NULL OR p_output_tokens < 0 THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_OUTPUT_TOKENS');
  END IF;

  v_io_sum := p_input_tokens::bigint + p_output_tokens::bigint;
  IF p_total_tokens IS NULL OR p_total_tokens < 1 OR p_total_tokens::bigint < v_io_sum THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_TOTAL_TOKENS');
  END IF;
  IF p_usage_source IS NULL OR p_usage_source NOT IN ('provider', 'estimated') THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_USAGE_SOURCE');
  END IF;
  IF p_provider_id IS NULL OR p_provider_id NOT IN ('gemini', 'openai', 'anthropic') THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_PROVIDER_ID');
  END IF;
  IF p_model_id IS NULL OR p_model_id !~ '^[a-zA-Z0-9._:/-]{1,120}$' THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'INVALID_MODEL_ID');
  END IF;

  -- Lock credit_balances FIRST (global lock order)
  PERFORM 1 FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'BALANCE_NOT_INITIALIZED');
  END IF;

  SELECT *
    INTO v_res
    FROM public.ai_credit_reservations
   WHERE request_id = p_request_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;
  IF v_res.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'RESERVATION_OWNERSHIP_MISMATCH');
  END IF;
  IF v_res.provider_id IS DISTINCT FROM p_provider_id OR v_res.model_id IS DISTINCT FROM p_model_id THEN
    RETURN jsonb_build_object('ok', false, 'markedPending', false, 'code', 'RESERVATION_METADATA_MISMATCH');
  END IF;

  IF v_res.status = 'settled' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'markedPending', false,
      'status', 'settled',
      'settlementAttempts', v_res.settlement_attempts
    );
  END IF;

  IF v_res.status NOT IN ('reserved', 'settlement_pending') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'markedPending', false,
      'status', v_res.status,
      'code', 'RESERVATION_NOT_RECOVERABLE'
    );
  END IF;

  v_safe_err := NULLIF(left(btrim(COALESCE(p_error_message, '')), 500), '');

  UPDATE public.ai_credit_reservations
     SET status = 'settlement_pending',
         tokens_input = p_input_tokens,
         tokens_output = p_output_tokens,
         total_tokens = p_total_tokens,
         usage_source = p_usage_source,
         settlement_error = COALESCE(v_safe_err, settlement_error, 'settlement_failed'),
         settlement_attempts = COALESCE(settlement_attempts, 0) + 1,
         last_settlement_attempt_at = v_now
   WHERE id = v_res.id
   RETURNING * INTO v_res;

  RETURN jsonb_build_object(
    'ok', true,
    'markedPending', true,
    'status', v_res.status,
    'settlementAttempts', v_res.settlement_attempts,
    'lastSettlementAttemptAt', v_res.last_settlement_attempt_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_ai_reservation_settlement_pending(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_ai_reservation_settlement_pending(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, TEXT, TEXT) TO service_role;

-- ============================================================================
-- 3. Update reserve_ai_credits & settle_ai_usage for settlement_pending parity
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
      'modelId', v_existing.model_id,
      'providerId', v_existing.provider_id,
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

  -- Step 3: Opportunistically reap ONLY expired 'reserved' holds (never 'settlement_pending')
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
      'modelId', v_existing.model_id,
      'providerId', v_existing.provider_id,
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
    'modelId', p_model_id,
    'providerId', p_provider_id,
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

  SELECT * INTO v_bal FROM public.credit_balances WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BALANCE_NOT_INITIALIZED');
  END IF;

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

  -- Both 'reserved' and 'settlement_pending' still retain their held reserved_credits.
  IF v_res.status IN ('reserved', 'settlement_pending') THEN
    v_effective_reserved := v_res.reserved_credits;
    v_was_late := FALSE;
  ELSE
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

  INSERT INTO public.usage_records (user_id, period_key, ai_tokens, ai_generations, ai_provider_usage, updated_at)
  VALUES (p_user_id, v_res.period_key, 0, 0, '{}'::jsonb, v_now)
  ON CONFLICT (user_id, period_key) DO NOTHING;

  SELECT *
    INTO v_usage
    FROM public.usage_records
   WHERE user_id = p_user_id
     AND period_key = v_res.period_key
     FOR UPDATE;

  IF v_usage.ai_tokens::bigint + p_total_tokens::bigint > v_int_max
     OR v_usage.ai_generations::bigint + 1 > v_int_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'USAGE_COUNTER_OVERFLOW');
  END IF;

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
         settlement_error = NULL,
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

-- ============================================================================
-- 4. RPC: reconcile_pending_ai_settlements
--    Replays recorded token usage for 'settlement_pending' reservations through
--    settle_ai_usage atomically.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reconcile_pending_ai_settlements(
  p_user_id TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec public.ai_credit_reservations%ROWTYPE;
  v_expected_cost INTEGER;
  v_settle_res JSONB;
  v_reconciled INTEGER := 0;
  v_failed INTEGER := 0;
  v_skipped INTEGER := 0;
  v_processed_ids JSONB := '[]'::jsonb;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_LIMIT');
  END IF;

  FOR v_rec IN
    SELECT *
      FROM public.ai_credit_reservations
     WHERE status = 'settlement_pending'
       AND (NULLIF(btrim(p_user_id), '') IS NULL OR user_id = p_user_id)
     ORDER BY last_settlement_attempt_at ASC NULLS FIRST, created_at ASC
     LIMIT p_limit
  LOOP
    IF v_rec.total_tokens < 1
       OR v_rec.total_tokens::bigint < (v_rec.tokens_input::bigint + v_rec.tokens_output::bigint)
       OR v_rec.usage_source IS NULL THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_expected_cost := LEAST(20, GREATEST(1, CEIL(v_rec.total_tokens / 500.0)::INTEGER));
    v_settle_res := public.settle_ai_usage(
      v_rec.user_id,
      v_rec.request_id,
      v_rec.period_key,
      v_rec.model_id,
      v_rec.provider_id,
      v_rec.tokens_input,
      v_rec.tokens_output,
      v_rec.total_tokens,
      v_rec.usage_source,
      v_expected_cost
    );

    IF COALESCE((v_settle_res ->> 'ok')::boolean, false) THEN
      v_reconciled := v_reconciled + 1;
      v_processed_ids := v_processed_ids || jsonb_build_array(v_rec.request_id);
    ELSE
      v_failed := v_failed + 1;
      UPDATE public.ai_credit_reservations
         SET settlement_attempts = COALESCE(settlement_attempts, 0) + 1,
             last_settlement_attempt_at = NOW(),
             settlement_error = COALESCE(NULLIF(v_settle_res ->> 'code', ''), settlement_error)
       WHERE id = v_rec.id
         AND status = 'settlement_pending';
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'reconciledCount', v_reconciled,
    'failedCount', v_failed,
    'skippedCount', v_skipped,
    'processedIds', v_processed_ids
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_pending_ai_settlements(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_pending_ai_settlements(TEXT, INTEGER) TO service_role;

COMMIT;
