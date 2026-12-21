import crypto from 'node:crypto';
import {
  shouldEnforceBillingReadOnly,
  trackBillingOperation,
  withBillingWriteAdmission,
} from '../middleware/billingWriteQuiesce.ts';
import {
  getBillingRepository,
  getDefaultPlans,
  type BillingCycle,
  type PaymentProviderId,
  type PlanId,
  type SubscriptionPlanRecord,
  type UserSubscriptionRecord,
} from './billingStore.ts';
import { grantPlanCredits } from './creditService.ts';

export async function getAllPlans(): Promise<SubscriptionPlanRecord[]> {
  return getBillingRepository().listPlans();
}

export async function getPlanById(planId: string): Promise<SubscriptionPlanRecord> {
  const found = await getBillingRepository().getPlanById(planId);
  if (!found || !found.isActive) {
    throw Object.assign(new Error(`Subscription plan "${planId}" not found or inactive.`), {
      status: 404,
      code: 'PLAN_NOT_FOUND',
    });
  }
  return found;
}

export async function getActiveSubscription(
  userId: string,
  userEmail = ''
): Promise<UserSubscriptionRecord> {
  const repo = getBillingRepository();
  const active = await repo.getActiveSubscription(userId);
  if (active) return active;

  const now = new Date().toISOString();
  const plans = await repo.listPlans();
  const freePlan = plans.find((p) => p.id === 'free') ?? getDefaultPlans()[0];

  if (shouldEnforceBillingReadOnly()) {
    return {
      id: `readonly-free-${userId}`,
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
  }

  return trackBillingOperation('free_subscription_init', async () => {
    const freeSub = await repo.insertSubscription({
      id: crypto.randomUUID(),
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
    });

    await grantPlanCredits(userId, freePlan.monthlyAiCredits, freeSub.id, 'Free plan activation');
    return freeSub;
  });
}

export async function getSubscriptionHistory(userId: string): Promise<UserSubscriptionRecord[]> {
  return getBillingRepository().listSubscriptions(userId);
}

/**
 * Only called internally by verified payment fulfillment OR for Free plan downgrades.
 */
export async function activatePaidOrVerifiedSubscription(params: {
  userId: string;
  userEmail: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  provider: PaymentProviderId | 'internal';
  providerSubscriptionId?: string | null;
}): Promise<UserSubscriptionRecord> {
  return withBillingWriteAdmission('activatePaidOrVerifiedSubscription', async () => {
    const repo = getBillingRepository();
    const plan = await getPlanById(params.planId);
    const now = new Date();
    const nowIso = now.toISOString();
    const durationDays = params.billingCycle === 'yearly' ? 365 : 30;
    const periodEndIso = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    await repo.cancelActiveSubscriptions(params.userId, nowIso);

    const nextSub = await repo.insertSubscription({
      id: crypto.randomUUID(),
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
    });

    await grantPlanCredits(
      params.userId,
      plan.monthlyAiCredits,
      nextSub.id,
      `${plan.name} (${params.billingCycle}) subscription activated`
    );
    return nextSub;
  });
}

export async function downgradeToFreePlan(
  userId: string,
  userEmail: string
): Promise<UserSubscriptionRecord> {
  return withBillingWriteAdmission('downgradeToFreePlan', () =>
    activatePaidOrVerifiedSubscription({
      userId,
      userEmail,
      planId: 'free',
      billingCycle: 'monthly',
      provider: 'internal',
    })
  );
}

export async function cancelUserSubscription(params: {
  userId: string;
  userEmail: string;
  immediate?: boolean;
}): Promise<UserSubscriptionRecord> {
  return withBillingWriteAdmission('cancelUserSubscription', async () => {
    const repo = getBillingRepository();
    const active = await getActiveSubscription(params.userId, params.userEmail);
    const nowIso = new Date().toISOString();

    if (active.planId === 'free') {
      throw Object.assign(new Error('The Free plan does not have an active paid subscription to cancel.'), {
        status: 400,
      });
    }

    if (params.immediate) {
      await repo.updateSubscription(active.id, {
        status: 'canceled',
        canceledAt: nowIso,
        updatedAt: nowIso,
      });
      return downgradeToFreePlan(params.userId, params.userEmail);
    }

    return repo.updateSubscription(active.id, {
      cancelAtPeriodEnd: true,
      canceledAt: nowIso,
      updatedAt: nowIso,
    });
  });
}

export async function renewUserSubscription(
  userId: string,
  userEmail: string
): Promise<UserSubscriptionRecord> {
  return withBillingWriteAdmission('renewUserSubscription', async () => {
    const repo = getBillingRepository();
    const active = await getActiveSubscription(userId, userEmail);
    const nowIso = new Date().toISOString();

    if (active.cancelAtPeriodEnd) {
      return repo.updateSubscription(active.id, {
        cancelAtPeriodEnd: false,
        canceledAt: null,
        updatedAt: nowIso,
      });
    }

    // Paid plan renewals require a verified checkout payment; Free plan extends its monthly window
    if (active.planId !== 'free') {
      throw Object.assign(
        new Error('Paid plan renewal requires a verified payment through Stripe or Razorpay.'),
        { status: 402, code: 'PAYMENT_REQUIRED_FOR_RENEWAL' }
      );
    }

    const durationDays = 30;
    const updated = await repo.updateSubscription(active.id, {
      currentPeriodStart: nowIso,
      currentPeriodEnd: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    });
    const plan = await getPlanById('free');
    await grantPlanCredits(userId, plan.monthlyAiCredits, updated.id, 'Free plan monthly renewal');
    return updated;
  });
}
