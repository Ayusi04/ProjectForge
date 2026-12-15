-- ProjectForge AI Core Platform Database Schema (Additive Migration)
-- Preserves existing 20261214_billing_schema.sql tables without modification or duplication.
-- Designed for Supabase PostgreSQL with strict Row Level Security (RLS).

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Shared Trigger & Legacy Migration Helpers
-- ============================================================================

CREATE OR REPLACE FUNCTION public.pf_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.pf_compute_legacy_user_key(p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  IF p_email IS NULL OR btrim(p_email) = '' THEN
    RETURN NULL;
  END IF;

  v_clean := lower(btrim(p_email));
  IF v_clean = 'daniel@northstarlabs.dev' THEN
    RETURN 'usr_daniel';
  ELSIF v_clean = 'admin@projectforge.dev' THEN
    RETURN 'usr_admin_root';
  ELSIF v_clean = 'ayusisharma04092008@gmail.com' THEN
    RETURN 'usr_owner';
  END IF;

  RETURN 'usr_' || substr(encode(digest(v_clean, 'sha256'), 'hex'), 1, 12);
END;
$$;

-- ============================================================================
-- 2. Core User & Project Tables
-- ============================================================================

-- 1. user_profiles
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT 'Developer',
  role_title TEXT NOT NULL DEFAULT 'Full-Stack Engineer',
  organization TEXT,
  avatar_url TEXT,
  app_role TEXT NOT NULL DEFAULT 'user' CHECK (app_role IN ('user', 'admin', 'super_admin')),
  plan_tier TEXT NOT NULL DEFAULT 'FREE' CHECK (plan_tier IN ('FREE', 'STARTER', 'PRO', 'ENTERPRISE')),
  legacy_user_key TEXT UNIQUE,
  ui_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON public.user_profiles(lower(email));

CREATE OR REPLACE FUNCTION public.pf_protect_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT;
  v_claims_raw TEXT;
BEGIN
  v_jwt_role := NULLIF(current_setting('request.jwt.claim.role', true), '');
  IF v_jwt_role IS NULL THEN
    v_claims_raw := NULLIF(current_setting('request.jwt.claims', true), '');
    IF v_claims_raw IS NOT NULL THEN
      BEGIN
        v_jwt_role := NULLIF(v_claims_raw::jsonb ->> 'role', '');
      EXCEPTION WHEN OTHERS THEN
        v_jwt_role := NULL;
      END;
    END IF;
  END IF;

  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND v_jwt_role IS DISTINCT FROM 'service_role' THEN
    IF NEW.app_role IS DISTINCT FROM OLD.app_role
       OR NEW.plan_tier IS DISTINCT FROM OLD.plan_tier
       OR NEW.legacy_user_key IS DISTINCT FROM OLD.legacy_user_key
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Protected profile fields can only be modified by server service_role.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

DROP TRIGGER IF EXISTS trg_user_profiles_protect_privileged ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_protect_privileged
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_protect_profile_privileged_columns();

CREATE OR REPLACE FUNCTION public.pf_handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT;
  v_name TEXT;
  v_avatar TEXT;
BEGIN
  v_email := COALESCE(NEW.email, '');
  v_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(v_email, '@', 1), ''),
    'Developer'
  );
  v_avatar := NULLIF(btrim(NEW.raw_user_meta_data ->> 'avatar_url'), '');

  INSERT INTO public.user_profiles (
    id,
    email,
    display_name,
    avatar_url,
    legacy_user_key
  )
  VALUES (
    NEW.id,
    v_email,
    v_name,
    v_avatar,
    public.pf_compute_legacy_user_key(v_email)
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Attach non-destructive trigger on auth.users without disturbing unrelated pre-existing triggers
DO $$
DECLARE
  v_pf_proc OID;
  v_existing_pf_trigger BOOLEAN;
  v_generic_trigger_exists BOOLEAN;
BEGIN
  v_pf_proc := 'public.pf_handle_new_auth_user()'::regproc::oid;

  SELECT EXISTS (
    SELECT 1
      FROM pg_trigger
     WHERE tgrelid = 'auth.users'::regclass
       AND NOT tgisinternal
       AND tgfoid = v_pf_proc
  ) INTO v_existing_pf_trigger;

  IF NOT v_existing_pf_trigger THEN
    SELECT EXISTS (
      SELECT 1
        FROM pg_trigger
       WHERE tgrelid = 'auth.users'::regclass
         AND NOT tgisinternal
         AND tgname = 'on_auth_user_created'
    ) INTO v_generic_trigger_exists;

    IF v_generic_trigger_exists THEN
      IF NOT EXISTS (
        SELECT 1
          FROM pg_trigger
         WHERE tgrelid = 'auth.users'::regclass
           AND NOT tgisinternal
           AND tgname = 'on_auth_user_created_pf'
      ) THEN
        CREATE TRIGGER on_auth_user_created_pf
          AFTER INSERT ON auth.users
          FOR EACH ROW
          EXECUTE FUNCTION public.pf_handle_new_auth_user();
      END IF;
    ELSE
      CREATE TRIGGER on_auth_user_created
        AFTER INSERT ON auth.users
        FOR EACH ROW
        EXECUTE FUNCTION public.pf_handle_new_auth_user();
    END IF;
  END IF;
END;
$$;

-- Non-destructive backfill for pre-existing auth.users rows
INSERT INTO public.user_profiles (
  id,
  email,
  display_name,
  avatar_url,
  legacy_user_key
)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(
    NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(btrim(u.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
    'Developer'
  ),
  NULLIF(btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
  public.pf_compute_legacy_user_key(COALESCE(u.email, ''))
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 2. projects
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  framework TEXT NOT NULL DEFAULT 'React + Vite'
    CHECK (framework IN ('React + Vite', 'Vite', 'Next.js App', 'Node.js', 'Full-Stack API', 'Analytics UI')),
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Building', 'Ready', 'Deployed')),
  preview_variant TEXT NOT NULL DEFAULT 'custom'
    CHECK (preview_variant IN ('ledger', 'commerce', 'telemetry', 'custom')),
  preview_url TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT 'main',
  repo_name TEXT,
  folders JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_projects_user_updated ON public.projects(user_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 3. project_files
CREATE TABLE IF NOT EXISTS public.project_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  name TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'typescript',
  content TEXT NOT NULL DEFAULT '',
  sha256 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, path)
);

CREATE INDEX IF NOT EXISTS idx_project_files_project_id ON public.project_files(project_id);
CREATE INDEX IF NOT EXISTS idx_project_files_user_project ON public.project_files(user_id, project_id);

DROP TRIGGER IF EXISTS trg_project_files_updated_at ON public.project_files;
CREATE TRIGGER trg_project_files_updated_at
  BEFORE UPDATE ON public.project_files
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 4. project_versions
CREATE TABLE IF NOT EXISTS public.project_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  modified_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  files_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_versions_project_created
  ON public.project_versions(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_versions_user_id ON public.project_versions(user_id);

-- 5. project_settings
CREATE TABLE IF NOT EXISTS public.project_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  default_model_id TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  ai_temperature NUMERIC(3, 2) NOT NULL DEFAULT 0.40 CHECK (ai_temperature >= 0 AND ai_temperature <= 2),
  custom_system_prompt TEXT,
  build_command TEXT NOT NULL DEFAULT 'npm run build',
  output_directory TEXT NOT NULL DEFAULT 'dist',
  editor_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_settings_user_id ON public.project_settings(user_id);

-- Safely consolidate any pre-existing duplicate global (project_id IS NULL) preference rows
-- by merging editor_preferences into the most recently updated survivor row before adding
-- the partial unique index.
DO $$
DECLARE
  v_dup_user UUID;
  v_survivor_id UUID;
  v_merged_prefs JSONB;
  v_fallback_prompt TEXT;
BEGIN
  FOR v_dup_user IN
    SELECT user_id
      FROM public.project_settings
     WHERE project_id IS NULL
     GROUP BY user_id
    HAVING COUNT(*) > 1
  LOOP
    SELECT id
      INTO v_survivor_id
      FROM public.project_settings
     WHERE user_id = v_dup_user AND project_id IS NULL
     ORDER BY updated_at DESC, created_at DESC, id DESC
     LIMIT 1;

    v_merged_prefs := '{}'::jsonb;
    SELECT COALESCE(jsonb_object_agg(kv.key, kv.value), '{}'::jsonb)
      INTO v_merged_prefs
      FROM (
        SELECT DISTINCT ON (entry.key) entry.key, entry.value
          FROM public.project_settings ps
          CROSS JOIN LATERAL jsonb_each(COALESCE(ps.editor_preferences, '{}'::jsonb)) AS entry(key, value)
         WHERE ps.user_id = v_dup_user AND ps.project_id IS NULL
         ORDER BY entry.key, ps.updated_at DESC, ps.created_at DESC, ps.id DESC
      ) kv;

    SELECT custom_system_prompt
      INTO v_fallback_prompt
      FROM public.project_settings
     WHERE user_id = v_dup_user
       AND project_id IS NULL
       AND NULLIF(btrim(COALESCE(custom_system_prompt, '')), '') IS NOT NULL
     ORDER BY updated_at DESC, created_at DESC, id DESC
     LIMIT 1;

    UPDATE public.project_settings
       SET editor_preferences = COALESCE(v_merged_prefs, '{}'::jsonb),
           custom_system_prompt = COALESCE(NULLIF(btrim(custom_system_prompt), ''), v_fallback_prompt)
     WHERE id = v_survivor_id;

    DELETE FROM public.project_settings
     WHERE user_id = v_dup_user
       AND project_id IS NULL
       AND id <> v_survivor_id;
  END LOOP;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_project_settings_user_global_unique
  ON public.project_settings(user_id)
  WHERE project_id IS NULL;

DROP TRIGGER IF EXISTS trg_project_settings_updated_at ON public.project_settings;
CREATE TRIGGER trg_project_settings_updated_at
  BEFORE UPDATE ON public.project_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 6. ai_generation_history
CREATE TABLE IF NOT EXISTS public.ai_generation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  provider_id TEXT,
  model_id TEXT,
  changed_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  pending_changes JSONB,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  tokens_input INTEGER NOT NULL DEFAULT 0 CHECK (tokens_input >= 0),
  tokens_output INTEGER NOT NULL DEFAULT 0 CHECK (tokens_output >= 0),
  credits_used INTEGER NOT NULL DEFAULT 0 CHECK (credits_used >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed', 'applied', 'rejected')),
  error_message TEXT,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_history_project_created
  ON public.ai_generation_history(project_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_history_user_created
  ON public.ai_generation_history(user_id, created_at DESC);

-- 7. deployments
CREATE TABLE IF NOT EXISTS public.deployments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  environment TEXT NOT NULL CHECK (environment IN ('Production', 'Preview')),
  branch TEXT NOT NULL DEFAULT 'main',
  commit_sha TEXT,
  provider TEXT NOT NULL DEFAULT 'vercel',
  external_deployment_id TEXT,
  status TEXT NOT NULL DEFAULT 'Queued'
    CHECK (status IN ('Queued', 'Building', 'Live', 'Failed', 'Canceled')),
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  deploy_url TEXT,
  logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_deployments_project_created
  ON public.deployments(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deployments_user_created
  ON public.deployments(user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_deployments_updated_at ON public.deployments;
CREATE TRIGGER trg_deployments_updated_at
  BEFORE UPDATE ON public.deployments
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 8. project_env_vars (ciphertext-enforced)
CREATE TABLE IF NOT EXISTS public.project_env_vars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  encrypted_value TEXT NOT NULL CHECK (encrypted_value LIKE 'enc:v1:%'),
  value_hint TEXT,
  environment TEXT NOT NULL DEFAULT 'Production' CHECK (environment IN ('Production', 'Preview', 'All')),
  is_secret BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, key, environment)
);

CREATE INDEX IF NOT EXISTS idx_project_env_vars_user_project
  ON public.project_env_vars(user_id, project_id);

DROP TRIGGER IF EXISTS trg_project_env_vars_updated_at ON public.project_env_vars;
CREATE TRIGGER trg_project_env_vars_updated_at
  BEFORE UPDATE ON public.project_env_vars
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 9. project_domains
CREATE TABLE IF NOT EXISTS public.project_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  domain TEXT NOT NULL UNIQUE,
  ssl_status TEXT NOT NULL DEFAULT 'Pending DNS' CHECK (ssl_status IN ('Verified', 'Pending DNS', 'Failed')),
  target TEXT NOT NULL,
  verification_record JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_domains_user_project
  ON public.project_domains(user_id, project_id);

DROP TRIGGER IF EXISTS trg_project_domains_updated_at ON public.project_domains;
CREATE TRIGGER trg_project_domains_updated_at
  BEFORE UPDATE ON public.project_domains
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 10. api_configurations (ciphertext-enforced for secrets)
CREATE TABLE IF NOT EXISTS public.api_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  config_name TEXT NOT NULL,
  encrypted_secret TEXT CHECK (encrypted_secret IS NULL OR encrypted_secret LIKE 'enc:v1:%'),
  key_last4 TEXT,
  public_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_configurations_user_provider
  ON public.api_configurations(user_id, provider);
CREATE UNIQUE INDEX IF NOT EXISTS idx_api_configs_account_unique
  ON public.api_configurations(user_id, provider, config_name)
  WHERE project_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_api_configs_project_unique
  ON public.api_configurations(project_id, provider, config_name)
  WHERE project_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_api_configurations_updated_at ON public.api_configurations;
CREATE TRIGGER trg_api_configurations_updated_at
  BEFORE UPDATE ON public.api_configurations
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 11. github_integrations (ciphertext-enforced tokens)
CREATE TABLE IF NOT EXISTS public.github_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  github_user_id BIGINT,
  github_login TEXT NOT NULL,
  avatar_url TEXT,
  encrypted_access_token TEXT NOT NULL CHECK (encrypted_access_token LIKE 'enc:v1:%'),
  token_scope TEXT,
  repo_full_name TEXT,
  owner TEXT,
  repo_name TEXT,
  default_branch TEXT NOT NULL DEFAULT 'main',
  last_synced_commit_sha TEXT,
  synced_file_shas JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at TIMESTAMPTZ,
  session_id_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.github_integrations ADD COLUMN IF NOT EXISTS session_id_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_github_integrations_user_id
  ON public.github_integrations(user_id);
CREATE INDEX IF NOT EXISTS idx_github_integrations_session_hash
  ON public.github_integrations(session_id_hash)
  WHERE session_id_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_github_account_per_user
  ON public.github_integrations(user_id)
  WHERE project_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_github_repo_per_project
  ON public.github_integrations(project_id)
  WHERE project_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_github_integrations_updated_at ON public.github_integrations;
CREATE TRIGGER trg_github_integrations_updated_at
  BEFORE UPDATE ON public.github_integrations
  FOR EACH ROW
  EXECUTE FUNCTION public.pf_set_updated_at();

-- 12. oauth_states (serverless-safe CSRF & PKCE state store)
CREATE TABLE IF NOT EXISTS public.oauth_states (
  state TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'github',
  nonce_hash TEXT NOT NULL,
  redirect_origin TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at ON public.oauth_states(expires_at);
CREATE INDEX IF NOT EXISTS idx_oauth_states_user_id ON public.oauth_states(user_id);

-- 13. user_activity_logs
CREATE TABLE IF NOT EXISTS public.user_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_activity_user_created
  ON public.user_activity_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_activity_project_created
  ON public.user_activity_logs(project_id, created_at DESC);

-- ============================================================================
-- 3. Safe Legacy User ID Backfill Helper (20261214_billing_schema bridge)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.pf_link_legacy_billing_records(
  p_auth_user_id UUID,
  p_email TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_legacy_key TEXT;
  v_new_id TEXT;
  v_updated INTEGER := 0;
  v_rows INTEGER := 0;
BEGIN
  IF p_auth_user_id IS NULL OR p_email IS NULL OR btrim(p_email) = '' THEN
    RETURN 0;
  END IF;

  -- Strict safety check: link legacy billing/admin records only when the auth.users row
  -- owns the exact lowercase email AND has verified email confirmation.
  IF NOT EXISTS (
    SELECT 1
      FROM auth.users u
     WHERE u.id = p_auth_user_id
       AND lower(btrim(COALESCE(u.email, ''))) = lower(btrim(p_email))
       AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN 0;
  END IF;

  v_legacy_key := public.pf_compute_legacy_user_key(p_email);
  v_new_id := p_auth_user_id::text;

  IF v_legacy_key IS NULL OR v_legacy_key = v_new_id THEN
    RETURN 0;
  END IF;

  UPDATE public.user_profiles
     SET legacy_user_key = v_legacy_key
   WHERE id = p_auth_user_id
     AND legacy_user_key IS NULL;

  IF to_regclass('public.admin_roles') IS NOT NULL THEN
    UPDATE public.admin_roles ar
       SET user_id = v_new_id, updated_at = NOW()
     WHERE ar.user_id = v_legacy_key
       AND lower(ar.email) = lower(btrim(p_email))
       AND NOT EXISTS (SELECT 1 FROM public.admin_roles x WHERE x.user_id = v_new_id);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.user_subscriptions') IS NOT NULL THEN
    UPDATE public.user_subscriptions
       SET user_id = v_new_id, updated_at = NOW()
     WHERE user_id = v_legacy_key;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.payments') IS NOT NULL THEN
    UPDATE public.payments
       SET user_id = v_new_id
     WHERE user_id = v_legacy_key;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.invoices') IS NOT NULL THEN
    UPDATE public.invoices
       SET user_id = v_new_id
     WHERE user_id = v_legacy_key;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.usage_records') IS NOT NULL THEN
    UPDATE public.usage_records ur
       SET user_id = v_new_id, updated_at = NOW()
     WHERE ur.user_id = v_legacy_key
       AND NOT EXISTS (
         SELECT 1 FROM public.usage_records x
          WHERE x.user_id = v_new_id AND x.period_key = ur.period_key
       );
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.credit_balances') IS NOT NULL THEN
    UPDATE public.credit_balances cb
       SET user_id = v_new_id, updated_at = NOW()
     WHERE cb.user_id = v_legacy_key
       AND NOT EXISTS (SELECT 1 FROM public.credit_balances x WHERE x.user_id = v_new_id);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.credit_transactions') IS NOT NULL THEN
    UPDATE public.credit_transactions
       SET user_id = v_new_id
     WHERE user_id = v_legacy_key;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  IF to_regclass('public.billing_events') IS NOT NULL THEN
    UPDATE public.billing_events
       SET user_id = v_new_id
     WHERE user_id = v_legacy_key;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_updated := v_updated + v_rows;
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.pf_link_legacy_billing_records(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pf_link_legacy_billing_records(UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.pf_link_legacy_billing_records(UUID, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.pf_link_legacy_billing_records(UUID, TEXT) TO service_role;

-- 14. revoked_access_tokens (serverless-persistent JWT revocation store)
CREATE TABLE IF NOT EXISTS public.revoked_access_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_revoked_access_tokens_expires_at
  ON public.revoked_access_tokens(expires_at);

-- 15. destructive_challenges (serverless-persistent single-use admin confirmation tokens)
CREATE TABLE IF NOT EXISTS public.destructive_challenges (
  nonce TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_destructive_challenges_expires_at
  ON public.destructive_challenges(expires_at);
CREATE INDEX IF NOT EXISTS idx_destructive_challenges_user_id
  ON public.destructive_challenges(user_id);

-- ============================================================================
-- 4. Row Level Security (RLS) Policies
-- ============================================================================

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_generation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deployments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_env_vars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.github_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revoked_access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.destructive_challenges ENABLE ROW LEVEL SECURITY;

-- user_profiles: users can read and update only their own profile (privileged columns locked by trigger)
DROP POLICY IF EXISTS "user_profiles_select_own" ON public.user_profiles;
CREATE POLICY "user_profiles_select_own"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "user_profiles_insert_own" ON public.user_profiles;
CREATE POLICY "user_profiles_insert_own"
  ON public.user_profiles FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND app_role = 'user'
    AND plan_tier = 'FREE'
  );

DROP POLICY IF EXISTS "user_profiles_update_own" ON public.user_profiles;
CREATE POLICY "user_profiles_update_own"
  ON public.user_profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- projects: strict owner-only CRUD
DROP POLICY IF EXISTS "projects_owner_all" ON public.projects;
CREATE POLICY "projects_owner_all"
  ON public.projects FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- project_files: verify both row user_id and parent project ownership
DROP POLICY IF EXISTS "project_files_owner_all" ON public.project_files;
CREATE POLICY "project_files_owner_all"
  ON public.project_files FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  );

-- project_versions: strict owner + parent project ownership
DROP POLICY IF EXISTS "project_versions_owner_all" ON public.project_versions;
CREATE POLICY "project_versions_owner_all"
  ON public.project_versions FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  );

-- project_settings: owner + optional parent project ownership
DROP POLICY IF EXISTS "project_settings_owner_all" ON public.project_settings;
CREATE POLICY "project_settings_owner_all"
  ON public.project_settings FOR ALL
  USING (
    auth.uid() = user_id
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects p
         WHERE p.id = project_id AND p.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects p
         WHERE p.id = project_id AND p.user_id = auth.uid()
      )
    )
  );

-- ai_generation_history: strict owner + parent project ownership
DROP POLICY IF EXISTS "ai_generation_history_owner_all" ON public.ai_generation_history;
CREATE POLICY "ai_generation_history_owner_all"
  ON public.ai_generation_history FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  );

-- deployments: strict owner + parent project ownership
DROP POLICY IF EXISTS "deployments_owner_all" ON public.deployments;
CREATE POLICY "deployments_owner_all"
  ON public.deployments FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  );

-- project_env_vars: owner + parent project ownership (ciphertext constrained; writes via server service_role recommended)
DROP POLICY IF EXISTS "project_env_vars_owner_all" ON public.project_env_vars;
CREATE POLICY "project_env_vars_owner_all"
  ON public.project_env_vars FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  );

-- project_domains: strict owner + parent project ownership
DROP POLICY IF EXISTS "project_domains_owner_all" ON public.project_domains;
CREATE POLICY "project_domains_owner_all"
  ON public.project_domains FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.user_id = auth.uid()
    )
  );

-- api_configurations: strict owner + optional parent project ownership
DROP POLICY IF EXISTS "api_configurations_owner_all" ON public.api_configurations;
CREATE POLICY "api_configurations_owner_all"
  ON public.api_configurations FOR ALL
  USING (
    auth.uid() = user_id
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects p
         WHERE p.id = project_id AND p.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects p
         WHERE p.id = project_id AND p.user_id = auth.uid()
      )
    )
  );

-- github_integrations: strict owner + optional parent project ownership
DROP POLICY IF EXISTS "github_integrations_owner_all" ON public.github_integrations;
CREATE POLICY "github_integrations_owner_all"
  ON public.github_integrations FOR ALL
  USING (
    auth.uid() = user_id
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects p
         WHERE p.id = project_id AND p.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects p
         WHERE p.id = project_id AND p.user_id = auth.uid()
      )
    )
  );

-- oauth_states: server service_role only (no client access policies)
DROP POLICY IF EXISTS "oauth_states_deny_client" ON public.oauth_states;
CREATE POLICY "oauth_states_deny_client"
  ON public.oauth_states FOR ALL
  USING (false)
  WITH CHECK (false);

-- user_activity_logs: owner read-only; inserts/audit retention managed by server service_role
DROP POLICY IF EXISTS "user_activity_logs_select_own" ON public.user_activity_logs;
CREATE POLICY "user_activity_logs_select_own"
  ON public.user_activity_logs FOR SELECT
  USING (auth.uid() = user_id);

-- revoked_access_tokens: server service_role only (no client access policies)
DROP POLICY IF EXISTS "revoked_access_tokens_deny_client" ON public.revoked_access_tokens;
CREATE POLICY "revoked_access_tokens_deny_client"
  ON public.revoked_access_tokens FOR ALL
  USING (false)
  WITH CHECK (false);

-- destructive_challenges: server service_role only (no client access policies)
DROP POLICY IF EXISTS "destructive_challenges_deny_client" ON public.destructive_challenges;
CREATE POLICY "destructive_challenges_deny_client"
  ON public.destructive_challenges FOR ALL
  USING (false)
  WITH CHECK (false);

COMMIT;
