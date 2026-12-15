import { apiFetch } from './apiClient';
import { getSupabaseAuthClient } from './supabaseAuthClient';
import type {
  AdminOverviewResponse,
  AdminRoleType,
  AdminUserSummary,
  BillingCycle,
  BillingOverviewResponse,
  CheckoutInitiationResult,
  InvoiceRecord,
  PaymentProviderId,
  PaymentProviderReadiness,
  PaymentRecord,
  PlanId,
  ServerSessionUser,
  SubscriptionPlan,
  UserSubscription,
} from '../types';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  code?: string;
  missingEnvVars?: string[];
  provider?: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await apiFetch(url, {
      credentials: 'include',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const body = (await res.json().catch(() => ({}))) as T & {
      error?: string;
      code?: string;
      missingEnvVars?: string[];
      provider?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: body.error || `Request failed (${res.status})`,
        code: body.code,
        missingEnvVars: body.missingEnvVars,
        provider: body.provider,
      };
    }

    return { ok: true, status: res.status, data: body };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error communicating with server.',
    };
  }
}

export function formatCurrencyCents(cents: number, currency = 'USD'): string {
  const dollars = cents / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(dollars);
  } catch {
    return `$${dollars.toFixed(2)}`;
  }
}

// --- User Session & RBAC ---

export async function fetchAuthSession(): Promise<
  ApiResult<{ authenticated: boolean; user: ServerSessionUser | null }>
> {
  return requestJson('/api/auth/session');
}

export async function logoutServerAuthSession(): Promise<ApiResult<{ ok: boolean }>> {
  try {
    const { error } = await getSupabaseAuthClient().auth.signOut();
    if (error) return { ok: false, status: 401, error: 'Unable to securely end the Supabase session.' };
    return { ok: true, status: 200, data: { ok: true } };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Unable to end the Supabase session.',
    };
  }
}

// --- Plans, Subscriptions & Checkout ---

export async function fetchBillingPlans(): Promise<
  ApiResult<{ plans: SubscriptionPlan[]; paymentProviders: PaymentProviderReadiness[] }>
> {
  return requestJson('/api/billing/plans');
}

export async function fetchBillingOverview(): Promise<ApiResult<BillingOverviewResponse>> {
  return requestJson('/api/billing/overview');
}

export async function downgradeToFreeSubscription(): Promise<
  ApiResult<{ ok: boolean; subscription: UserSubscription }>
> {
  return requestJson('/api/billing/subscription/downgrade-free', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function cancelUserSubscription(
  immediate = false
): Promise<ApiResult<{ ok: boolean; subscription: UserSubscription }>> {
  return requestJson('/api/billing/subscription/cancel', {
    method: 'POST',
    body: JSON.stringify({ immediate }),
  });
}

export async function renewUserSubscription(): Promise<
  ApiResult<{ ok: boolean; subscription: UserSubscription }>
> {
  return requestJson('/api/billing/subscription/renew', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function initiatePlanCheckout(params: {
  planId: PlanId;
  billingCycle: BillingCycle;
  provider: PaymentProviderId;
}): Promise<ApiResult<{ ok: boolean; checkout: CheckoutInitiationResult }>> {
  return requestJson('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function verifyClientPayment(params: {
  provider: PaymentProviderId;
  orderOrSessionId: string;
  payload?: Record<string, string>;
}): Promise<
  ApiResult<{
    verified: boolean;
    payment: PaymentRecord;
    subscription?: UserSubscription;
    invoice?: InvoiceRecord;
    reason?: string;
  }>
> {
  return requestJson('/api/billing/verify-payment', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchInvoiceById(
  invoiceId: string
): Promise<ApiResult<{ invoice: InvoiceRecord }>> {
  return requestJson(`/api/billing/invoices/${encodeURIComponent(invoiceId)}`);
}

// --- Usage Metering ---

export async function syncWorkspaceMetrics(params: {
  projectCount: number;
  storageMb: number;
}): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson('/api/usage/sync-metrics', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function checkProjectCreationAllowed(
  currentCount: number
): Promise<ApiResult<{ ok: boolean; allowed: boolean }>> {
  return requestJson('/api/usage/check-project', {
    method: 'POST',
    body: JSON.stringify({ currentCount }),
  });
}

export async function recordDeploymentUsage(): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson('/api/usage/record-deployment', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// --- Razorpay Browser Modal Loader ---

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const w = window as unknown as { Razorpay?: unknown };
  if (w.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

// --- Admin Endpoints (Protected by Server RBAC) ---

export async function fetchAdminOverview(): Promise<ApiResult<AdminOverviewResponse>> {
  return requestJson('/api/admin/overview');
}

export async function fetchAdminUsers(): Promise<ApiResult<{ users: AdminUserSummary[] }>> {
  return requestJson('/api/admin/users');
}

export async function updateAdminUserRole(
  targetUserId: string,
  role: AdminRoleType
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson(`/api/admin/users/${encodeURIComponent(targetUserId)}/role`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
}

export async function adjustAdminUserCredits(
  targetUserId: string,
  delta: number,
  reason: string
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson(`/api/admin/users/${encodeURIComponent(targetUserId)}/credits`, {
    method: 'POST',
    body: JSON.stringify({ delta, reason }),
  });
}

export async function updateAdminPlanLimits(
  planId: PlanId,
  patch: Partial<SubscriptionPlan>
): Promise<ApiResult<{ ok: boolean; plan: SubscriptionPlan }>> {
  return requestJson(`/api/admin/plans/${encodeURIComponent(planId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function refundAdminPayment(
  paymentId: string,
  reason?: string
): Promise<ApiResult<{ ok: boolean; payment: PaymentRecord }>> {
  return requestJson(`/api/admin/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}
