-- ProjectForge AI SaaS Billing, Subscription, Usage Metering & Admin Schema
-- Compatible with Supabase PostgreSQL with Row-Level Security (RLS)

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Subscription Plans (configurable by verified administrators)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY, -- 'free' | 'starter' | 'pro' | 'enterprise'
  tier TEXT NOT NULL UNIQUE CHECK (tier IN ('FREE', 'STARTER', 'PRO', 'ENTERPRISE')),
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  monthly_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (monthly_price_cents >= 0),
  yearly_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (yearly_price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  monthly_ai_credits INTEGER NOT NULL DEFAULT 100,
  max_projects INTEGER NOT NULL DEFAULT 3,
  allowed_ai_providers TEXT[] NOT NULL DEFAULT ARRAY['gemini'],
  allowed_ai_models TEXT[] NOT NULL DEFAULT ARRAY['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  cloud_execution_minutes INTEGER NOT NULL DEFAULT 30,
  storage_limit_mb INTEGER NOT NULL DEFAULT 250,
  max_deployments_per_month INTEGER NOT NULL DEFAULT 10,
  github_integration BOOLEAN NOT NULL DEFAULT FALSE,
  custom_domains BOOLEAN NOT NULL DEFAULT FALSE,
  priority_processing BOOLEAN NOT NULL DEFAULT FALSE,
  team_collaboration BOOLEAN NOT NULL DEFAULT FALSE,
  advanced_permissions BOOLEAN NOT NULL DEFAULT FALSE,
  custom_infrastructure BOOLEAN NOT NULL DEFAULT FALSE,
  priority_support BOOLEAN NOT NULL DEFAULT FALSE,
  is_custom_pricing BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Admin Roles (authoritative server-side RBAC)
CREATE TABLE IF NOT EXISTS public.admin_roles (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'super_admin')),
  granted_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. User Subscriptions
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL,
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled', 'trialing', 'pending_payment')),
  provider TEXT CHECK (provider IN ('stripe', 'razorpay', 'internal')),
  provider_subscription_id TEXT,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_user_id ON public.user_subscriptions(user_id);

-- 4. Payments (never stores raw card PAN/CVV; stores provider transaction metadata only)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL DEFAULT '',
  subscription_id UUID REFERENCES public.user_subscriptions(id) ON DELETE SET NULL,
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'razorpay')),
  provider_order_or_session_id TEXT NOT NULL UNIQUE,
  provider_payment_id TEXT UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'succeeded', 'failed', 'refunded')),
  failure_reason TEXT,
  refunded_amount_cents INTEGER NOT NULL DEFAULT 0,
  refunded_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS user_email TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);

-- 5. Invoices (generated strictly upon verified payment)
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
  plan_name TEXT NOT NULL DEFAULT '',
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'void', 'refunded')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS plan_name TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id);

-- 6. Usage Records (monthly period buckets, computed & enforced server-side)
CREATE TABLE IF NOT EXISTS public.usage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  period_key TEXT NOT NULL, -- 'YYYY-MM'
  ai_tokens INTEGER NOT NULL DEFAULT 0,
  ai_generations INTEGER NOT NULL DEFAULT 0,
  ai_provider_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
  cloud_execution_minutes NUMERIC(10, 2) NOT NULL DEFAULT 0,
  workspace_hours NUMERIC(10, 2) NOT NULL DEFAULT 0,
  storage_mb NUMERIC(10, 2) NOT NULL DEFAULT 0,
  deployments_count INTEGER NOT NULL DEFAULT 0,
  project_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, period_key)
);

-- 7. Credit Balances (server-controlled; direct client writes denied by RLS)
CREATE TABLE IF NOT EXISTS public.credit_balances (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  monthly_allowance INTEGER NOT NULL DEFAULT 100,
  period_key TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Credit Transactions (immutable ledger)
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('plan_grant', 'ai_usage', 'cloud_usage', 'admin_adjustment', 'refund_clawback')),
  reference_id TEXT,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_credit_tx_user_id ON public.credit_transactions(user_id);

-- 9. Billing Events (idempotent webhook & subscription lifecycle log)
CREATE TABLE IF NOT EXISTS public.billing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  user_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Row-Level Security Policies
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

-- Plans are readable by authenticated or public pricing viewers; writable only by service_role/admin
DROP POLICY IF EXISTS "plans_read_all" ON public.subscription_plans;
CREATE POLICY "plans_read_all" ON public.subscription_plans FOR SELECT USING (true);

-- Users can read only their own rows; all mutations happen strictly via server service_role
DROP POLICY IF EXISTS "subs_read_own" ON public.user_subscriptions;
CREATE POLICY "subs_read_own" ON public.user_subscriptions FOR SELECT USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "payments_read_own" ON public.payments;
CREATE POLICY "payments_read_own" ON public.payments FOR SELECT USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "invoices_read_own" ON public.invoices;
CREATE POLICY "invoices_read_own" ON public.invoices FOR SELECT USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "usage_read_own" ON public.usage_records;
CREATE POLICY "usage_read_own" ON public.usage_records FOR SELECT USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "credits_read_own" ON public.credit_balances;
CREATE POLICY "credits_read_own" ON public.credit_balances FOR SELECT USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "credit_tx_read_own" ON public.credit_transactions;
CREATE POLICY "credit_tx_read_own" ON public.credit_transactions FOR SELECT USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "admin_roles_read_own" ON public.admin_roles;
CREATE POLICY "admin_roles_read_own" ON public.admin_roles FOR SELECT USING (auth.uid()::text = user_id);

-- billing_events: server service_role only (explicitly deny client roles)
DROP POLICY IF EXISTS "billing_events_deny_client" ON public.billing_events;
CREATE POLICY "billing_events_deny_client"
  ON public.billing_events FOR ALL
  USING (false)
  WITH CHECK (false);

-- Idempotent seed of default subscription plans (never overwrites admin-customized plan rows)
INSERT INTO public.subscription_plans (
  id, tier, name, tagline,
  monthly_price_cents, yearly_price_cents, currency,
  monthly_ai_credits, max_projects, allowed_ai_providers, allowed_ai_models,
  cloud_execution_minutes, storage_limit_mb, max_deployments_per_month,
  github_integration, custom_domains, priority_processing,
  team_collaboration, advanced_permissions, custom_infrastructure,
  priority_support, is_custom_pricing, is_active
)
VALUES
  (
    'free', 'FREE', 'Free',
    'Explore AI scaffolding, browser live preview, and local workspace drafts.',
    0, 0, 'USD',
    100, 3,
    ARRAY['gemini'],
    ARRAY['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
    30, 250, 10,
    FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, TRUE
  ),
  (
    'starter', 'STARTER', 'Starter',
    'For solo builders shipping real apps with GitHub sync and multi-provider AI.',
    1900, 18000, 'USD',
    1500, 15,
    ARRAY['gemini', 'openai', 'anthropic'],
    ARRAY['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gpt-4.1-mini', 'claude-3-7-sonnet-latest'],
    300, 2048, 100,
    TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, TRUE
  ),
  (
    'pro', 'PRO', 'Pro',
    'Production engineering velocity with advanced models, custom domains, and priority queues.',
    4900, 46800, 'USD',
    6000, 100,
    ARRAY['gemini', 'openai', 'anthropic'],
    ARRAY['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gpt-4.1', 'gpt-4.1-mini', 'claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest'],
    1500, 20480, 1000,
    TRUE, TRUE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, TRUE
  ),
  (
    'enterprise', 'ENTERPRISE', 'Enterprise',
    'Custom usage quotas, team collaboration, RBAC governance, and dedicated infrastructure.',
    29900, 299000, 'USD',
    50000, 1000,
    ARRAY['gemini', 'openai', 'anthropic'],
    ARRAY['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gpt-4.1', 'gpt-4.1-mini', 'claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest'],
    10000, 204800, 10000,
    TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
