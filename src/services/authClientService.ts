import { fetchPublicAuthConfig, getSupabaseBrowserClient } from '../lib/supabaseClient';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  requiresEmailVerification?: boolean;
  message?: string;
}

export async function getAuthAccessToken(): Promise<string | null> {
  const supabase = await getSupabaseBrowserClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    return null;
  }

  const expiresAtMs = (data.session.expires_at ?? 0) * 1000;
  if (expiresAtMs > 0 && expiresAtMs - Date.now() < 30_000) {
    const refreshed = await supabase.auth.refreshSession();
    return refreshed.data.session?.access_token ?? null;
  }

  return data.session.access_token;
}

export async function getAuthHeaders(
  extraHeaders?: Record<string, string>
): Promise<Record<string, string>> {
  const token = await getAuthAccessToken();
  return {
    ...(extraHeaders ?? {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function authorizedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const headers = new Headers(init?.headers);
  const token = await getAuthAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(input, {
    credentials: 'include',
    ...init,
    headers,
  });
}

export async function requestDestructiveChallenge(
  action: string,
  target: string
): Promise<{ ok: boolean; challengeToken?: string; error?: string; code?: string }> {
  try {
    const res = await authorizedFetch('/api/database/destructive-challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, target }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      challengeToken?: string;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok || !data.challengeToken) {
      return {
        ok: false,
        error: data.error || `Failed to authorize destructive action (${res.status})`,
        code: data.code,
      };
    }
    return { ok: true, challengeToken: data.challengeToken };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error requesting confirmation token.',
    };
  }
}

export async function getSupabaseAuthAvailability(): Promise<{ configured: boolean }> {
  const config = await fetchPublicAuthConfig();
  return { configured: config.configured };
}

export async function signUpWithEmail(params: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthActionResult> {
  const trimmedName = params.name.trim();
  const trimmedEmail = params.email.trim().toLowerCase();
  if (!trimmedName) {
    return { ok: false, error: 'Enter your full name to create your account.' };
  }
  if (!trimmedEmail || !trimmedEmail.includes('@')) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (params.password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }

  const supabase = await getSupabaseBrowserClient();
  if (!supabase) {
    return {
      ok: false,
      code: 'SUPABASE_NOT_CONFIGURED',
      error:
        'Supabase Authentication is not configured on the server yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.',
    };
  }

  const { data, error } = await supabase.auth.signUp({
    email: trimmedEmail,
    password: params.password,
    options: {
      data: { full_name: trimmedName, name: trimmedName },
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });

  if (error) {
    return { ok: false, error: error.message, code: error.code };
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      ok: false,
      error: 'An account with this email already exists. Try signing in or resetting your password.',
    };
  }

  if (!data.session) {
    return {
      ok: true,
      requiresEmailVerification: true,
      message: `Check ${trimmedEmail} for a verification link before signing in.`,
    };
  }

  return { ok: true, requiresEmailVerification: false };
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
}): Promise<AuthActionResult> {
  const trimmedEmail = params.email.trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes('@')) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (!params.password) {
    return { ok: false, error: 'Enter your password.' };
  }

  const supabase = await getSupabaseBrowserClient();
  if (!supabase) {
    return {
      ok: false,
      code: 'SUPABASE_NOT_CONFIGURED',
      error:
        'Supabase Authentication is not configured on the server yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.',
    };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: trimmedEmail,
    password: params.password,
  });

  if (error) {
    const lower = error.message.toLowerCase();
    if (lower.includes('email not confirmed')) {
      return {
        ok: false,
        requiresEmailVerification: true,
        code: 'EMAIL_NOT_CONFIRMED',
        error: 'Your email address is not verified yet. Check your inbox or resend the verification email.',
      };
    }
    return { ok: false, error: error.message, code: error.code };
  }

  if (!data.session) {
    return { ok: false, error: 'Sign-in did not establish a valid session.' };
  }

  return { ok: true };
}

export async function resendVerificationEmail(email: string): Promise<AuthActionResult> {
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes('@')) {
    return { ok: false, error: 'Enter your email address first.' };
  }
  const supabase = await getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase Authentication is not configured.' };
  }

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: trimmedEmail,
    options: {
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });

  if (error) {
    return { ok: false, error: error.message, code: error.code };
  }

  return {
    ok: true,
    message: `Verification email sent to ${trimmedEmail}.`,
  };
}

export async function sendPasswordResetEmail(email: string): Promise<AuthActionResult> {
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes('@')) {
    return { ok: false, error: 'Enter the email address for your account.' };
  }

  const supabase = await getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase Authentication is not configured.' };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
    redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
  });

  if (error) {
    return { ok: false, error: error.message, code: error.code };
  }

  return {
    ok: true,
    message: `If an account exists for ${trimmedEmail}, a password reset link has been sent.`,
  };
}

export async function updateRecoveredPassword(newPassword: string): Promise<AuthActionResult> {
  if (newPassword.length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters.' };
  }
  const supabase = await getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase Authentication is not configured.' };
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    return { ok: false, error: error.message, code: error.code };
  }

  return { ok: true, message: 'Password updated successfully.' };
}

export async function signInWithGoogleOAuth(): Promise<AuthActionResult> {
  const supabase = await getSupabaseBrowserClient();
  if (!supabase) {
    return {
      ok: false,
      code: 'SUPABASE_NOT_CONFIGURED',
      error:
        'Supabase Authentication is not configured on the server yet. Configure Supabase keys to use OAuth sign-in.',
    };
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });

  if (error) {
    return { ok: false, error: error.message, code: error.code };
  }
  return { ok: true };
}

export async function signOutClient(): Promise<void> {
  const token = await getAuthAccessToken();
  if (token) {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }).catch(() => {});
  }

  const supabase = await getSupabaseBrowserClient();
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
}
