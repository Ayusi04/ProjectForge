import crypto from 'node:crypto';
import {
  commitBillingState,
  getBillingState,
  getDefaultPlans,
  type BillingCycle,
  type PaymentProviderId,
  type PlanId,
  type SubscriptionPlanRecord,
  type UserSubscriptionRecord,
} from './billingStore.ts';
import { grantPlanCredits } from './creditService.ts';

export function getAllPlans(): SubscriptionPlanRecord[] {
  const state = getBillingState();
  return state.subscriptionPlans;
}

export function getPlanById(planId: string): SubscriptionPlanRecord {
  const state = getBillingState();
  const found = state.subscriptionPlans.find((p) => p.id === planId && p.isActive);
  if (!found) {
    throw Object.assign(new Error(`Subscription plan "${planId}" not found or inactive.`), {
      status: 404,
      code: 'PLAN_NOT_FOUND',
    });
  }
  return found;
}

export function getActiveSubscription(userId: string, userEmail = ''): UserSubscriptionRecord {
  const state = getBillingState();
  const active = state.userSubscriptions.find(
    (s) => s.userId === userId && (s.status === 'active' || s.status === 'trialing')
  );
  if (active) return active;

  const now = new Date().toISOString();
  const freeSub: UserSubscriptionRecord = {
    id: `sub_${crypto.randomUUID()}`,
    userId,
    userEmail: userEmail || 'developer@projectforge.dev',
    planId: 'free',
    billingCycle: 'monthly',
    status: 'active',
    provider: 'internal',
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: now,
    updatedAt: now,
  };
  state.userSubscriptions.unshift(freeSub);
  const freePlan = state.subscriptionPlans.find((p) => p.id === 'free') ?? getDefaultPlans()[0];
  grantPlanCredits(userId, freePlan.monthlyAiCredits, freeSub.id, 'Free plan activation');
  commitBillingState();
  return freeSub;
}

export function getSubscriptionHistory(userId: string): UserSubscriptionRecord[] {
  const state = getBillingState();
  return state.userSubscriptions
    .filter((s) => s.userId === userId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/**
 * Only called internally by verified payment fulfillment OR for Free plan downgrades.
 */
export function activatePaidOrVerifiedSubscription(params: {
  userId: string;
  userEmail: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  provider: PaymentProviderId | 'internal';
  providerSubscriptionId?: string | null;
}): UserSubscriptionRecord {
  const state = getBillingState();
  const plan = getPlanById(params.planId);
  const now = new Date();
  const nowIso = now.toISOString();
  const durationDays = params.billingCycle === 'yearly' ? 365 : 30;
  const periodEndIso = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

  // Supersede previous active subscription
  for (const sub of state.userSubscriptions) {
    if (sub.userId === params.userId && sub.status === 'active') {
      sub.status = 'canceled';
      sub.canceledAt = nowIso;
      sub.updatedAt = nowIso;
    }
  }

  const nextSub: UserSubscriptionRecord = {
    id: `sub_${crypto.randomUUID()}`,
    userId: params.userId,
    userEmail: params.userEmail,
    planId: plan.id,
    billingCycle: params.billingCycle,
    status: 'active',
    provider: params.provider,
    providerSubscriptionId: params.providerSubscriptionId ?? null,
    currentPeriodStart: nowIso,
    currentPeriodEnd: periodEndIso,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  state.userSubscriptions.unshift(nextSub);
  grantPlanCredits(
    params.userId,
    plan.monthlyAiCredits,
    nextSub.id,
    `${plan.name} (${params.billingCycle}) subscription activated`
  );
  commitBillingState();
  return nextSub;
}

export function downgradeToFreePlan(userId: string, userEmail: string): UserSubscriptionRecord {
  return activatePaidOrVerifiedSubscription({
    userId,
    userEmail,
    planId: 'free',
    billingCycle: 'monthly',
    provider: 'internal',
  });
}

export function cancelUserSubscription(params: {
  userId: string;
  userEmail: string;
  immediate?: boolean;
}): UserSubscriptionRecord {
  const state = getBillingState();
  const active = getActiveSubscription(params.userId, params.userEmail);
  const nowIso = new Date().toISOString();

  if (active.planId === 'free') {
    throw Object.assign(new Error('The Free plan does not have an active paid subscription to cancel.'), {
      status: 400,
    });
  }

  if (params.immediate) {
    active.status = 'canceled';
    active.canceledAt = nowIso;
    active.updatedAt = nowIso;
    commitBillingState();
    return downgradeToFreePlan(params.userId, params.userEmail);
  }

  active.cancelAtPeriodEnd = true;
  active.canceledAt = nowIso;
  active.updatedAt = nowIso;
  commitBillingState();
  return active;
}

export function renewUserSubscription(userId: string, userEmail: string): UserSubscriptionRecord {
  const active = getActiveSubscription(userId, userEmail);
  const nowIso = new Date().toISOString();

  if (active.cancelAtPeriodEnd) {
    active.cancelAtPeriodEnd = false;
    active.canceledAt = null;
    active.updatedAt = nowIso;
    commitBillingState();
    return active;
  }

  // Paid plan renewals require a verified checkout payment; Free plan extends its monthly window
  if (active.planId !== 'free') {
    throw Object.assign(
      new Error('Paid plan renewal requires a verified payment through Stripe or Razorpay.'),
      { status: 402, code: 'PAYMENT_REQUIRED_FOR_RENEWAL' }
    );
  }

  const durationDays = 30;
  active.currentPeriodStart = nowIso;
  active.currentPeriodEnd = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
  active.updatedAt = nowIso;
  const plan = getPlanById('free');
  grantPlanCredits(userId, plan.monthlyAiCredits, active.id, 'Free plan monthly renewal');
  commitBillingState();
  return active;
}
