import {
  commitBillingState,
  getBillingState,
  getCurrentPeriodKey,
  type AdminRoleType,
  type PlanId,
  type SubscriptionPlanRecord,
} from './billingStore.ts';
import { adminAdjustCredits, getUserCreditBalance } from './creditService.ts';
import { getPaymentProvidersStatus } from './paymentService.ts';
import { getSecurityEvents } from './securityMiddleware.ts';

export function getAdminAnalyticsOverview() {
  const state = getBillingState();
  const periodKey = getCurrentPeriodKey();

  const totalUsers = state.adminRoles.length;
  const activeSubs = state.userSubscriptions.filter((s) => s.status === 'active');

  const distribution: Record<string, number> = {
    FREE: 0,
    STARTER: 0,
    PRO: 0,
    ENTERPRISE: 0,
  };

  let monthlyRecurringRevenueCents = 0;

  for (const sub of activeSubs) {
    const plan = state.subscriptionPlans.find((p) => p.id === sub.planId);
    if (!plan) continue;
    distribution[plan.tier] = (distribution[plan.tier] ?? 0) + 1;

    // MRR computed strictly from verified paid active subscriptions
    if (plan.id !== 'free' && sub.provider !== 'internal') {
      const monthlyContrib =
        sub.billingCycle === 'yearly'
          ? Math.round(plan.yearlyPriceCents / 12)
          : plan.monthlyPriceCents;
      monthlyRecurringRevenueCents += monthlyContrib;
    }
  }

  const periodUsage = state.usageRecords.filter((u) => u.periodKey === periodKey);
  const totalAiTokens = periodUsage.reduce((acc, u) => acc + u.aiTokens, 0);
  const totalAiGenerations = periodUsage.reduce((acc, u) => acc + u.aiGenerations, 0);
  const totalCloudMinutes = Number(
    periodUsage.reduce((acc, u) => acc + u.cloudExecutionMinutes, 0).toFixed(2)
  );
  const totalStorageMb = Number(
    periodUsage.reduce((acc, u) => acc + u.storageMb, 0).toFixed(2)
  );

  const succeededPayments = state.payments.filter((p) => p.status === 'succeeded');
  const totalCollectedCents = succeededPayments.reduce((acc, p) => acc + p.amountCents, 0);

  return {
    periodKey,
    totalUsers,
    activeSubscriptions: activeSubs.length,
    activePaidSubscriptions: activeSubs.filter((s) => s.planId !== 'free').length,
    monthlyRecurringRevenueCents,
    totalCollectedCents,
    subscriptionDistribution: distribution,
    consumption: {
      totalAiTokens,
      totalAiGenerations,
      totalCloudMinutes,
      totalStorageMb,
    },
    payments: state.payments.slice(0, 100),
    invoices: state.invoices.slice(0, 100),
    plans: state.subscriptionPlans,
    paymentProviders: getPaymentProvidersStatus(),
    securityEvents: getSecurityEvents(),
  };
}

export function listUsersForAdmin() {
  const state = getBillingState();
  const periodKey = getCurrentPeriodKey();

  return state.adminRoles.map((u) => {
    const sub = state.userSubscriptions.find((s) => s.userId === u.userId && s.status === 'active');
    const plan = state.subscriptionPlans.find((p) => p.id === (sub?.planId ?? 'free'));
    const credits = getUserCreditBalance(u.userId);
    const usage = state.usageRecords.find(
      (rec) => rec.userId === u.userId && rec.periodKey === periodKey
    );

    return {
      userId: u.userId,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      planId: sub?.planId ?? 'free',
      planTier: plan?.tier ?? 'FREE',
      subscriptionStatus: sub?.status ?? 'active',
      creditBalance: credits.balance,
      monthlyAllowance: credits.monthlyAllowance,
      aiTokens: usage?.aiTokens ?? 0,
      aiGenerations: usage?.aiGenerations ?? 0,
      cloudMinutes: usage?.cloudExecutionMinutes ?? 0,
      storageMb: usage?.storageMb ?? 0,
      createdAt: u.createdAt,
    };
  });
}

export function updateUserAdminRole(params: {
  targetUserId: string;
  nextRole: AdminRoleType;
  actorUserId: string;
  actorEmail: string;
}) {
  const state = getBillingState();
  const target = state.adminRoles.find((r) => r.userId === params.targetUserId);
  if (!target) {
    throw Object.assign(new Error('Target user not found.'), { status: 404 });
  }

  if (target.userId === params.actorUserId && params.nextRole === 'user') {
    throw Object.assign(new Error('Administrators cannot revoke their own admin role.'), {
      status: 400,
    });
  }

  target.role = params.nextRole;
  target.grantedBy = params.actorEmail;
  target.updatedAt = new Date().toISOString();
  commitBillingState();
  return target;
}

export function updatePlanLimitsByAdmin(
  planId: PlanId,
  patch: Partial<
    Pick<
      SubscriptionPlanRecord,
      | 'name'
      | 'tagline'
      | 'monthlyPriceCents'
      | 'yearlyPriceCents'
      | 'monthlyAiCredits'
      | 'maxProjects'
      | 'allowedAiProviders'
      | 'allowedAiModels'
      | 'cloudExecutionMinutes'
      | 'storageLimitMb'
      | 'maxDeploymentsPerMonth'
      | 'githubIntegration'
      | 'customDomains'
      | 'priorityProcessing'
      | 'teamCollaboration'
      | 'advancedPermissions'
      | 'customInfrastructure'
      | 'prioritySupport'
      | 'isCustomPricing'
      | 'isActive'
    >
  >
): SubscriptionPlanRecord {
  const state = getBillingState();
  const plan = state.subscriptionPlans.find((p) => p.id === planId);
  if (!plan) {
    throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
  }

  if (typeof patch.name === 'string' && patch.name.trim()) plan.name = patch.name.trim();
  if (typeof patch.tagline === 'string') plan.tagline = patch.tagline.trim();
  if (typeof patch.monthlyPriceCents === 'number' && patch.monthlyPriceCents >= 0) {
    plan.monthlyPriceCents = Math.round(patch.monthlyPriceCents);
  }
  if (typeof patch.yearlyPriceCents === 'number' && patch.yearlyPriceCents >= 0) {
    plan.yearlyPriceCents = Math.round(patch.yearlyPriceCents);
  }
  if (typeof patch.monthlyAiCredits === 'number' && patch.monthlyAiCredits >= 0) {
    plan.monthlyAiCredits = Math.round(patch.monthlyAiCredits);
  }
  if (typeof patch.maxProjects === 'number' && patch.maxProjects >= 1) {
    plan.maxProjects = Math.round(patch.maxProjects);
  }
  if (typeof patch.cloudExecutionMinutes === 'number' && patch.cloudExecutionMinutes >= 0) {
    plan.cloudExecutionMinutes = Math.round(patch.cloudExecutionMinutes);
  }
  if (typeof patch.storageLimitMb === 'number' && patch.storageLimitMb >= 0) {
    plan.storageLimitMb = Math.round(patch.storageLimitMb);
  }
  if (typeof patch.maxDeploymentsPerMonth === 'number' && patch.maxDeploymentsPerMonth >= 0) {
    plan.maxDeploymentsPerMonth = Math.round(patch.maxDeploymentsPerMonth);
  }
  if (Array.isArray(patch.allowedAiProviders) && patch.allowedAiProviders.length > 0) {
    plan.allowedAiProviders = patch.allowedAiProviders;
  }
  if (Array.isArray(patch.allowedAiModels) && patch.allowedAiModels.length > 0) {
    plan.allowedAiModels = patch.allowedAiModels;
  }

  const boolKeys = [
    'githubIntegration',
    'customDomains',
    'priorityProcessing',
    'teamCollaboration',
    'advancedPermissions',
    'customInfrastructure',
    'prioritySupport',
    'isCustomPricing',
    'isActive',
  ] as const;
  for (const key of boolKeys) {
    if (typeof patch[key] === 'boolean') {
      plan[key] = patch[key];
    }
  }

  plan.updatedAt = new Date().toISOString();
  commitBillingState();
  return plan;
}

export function adjustCreditsByAdmin(params: {
  targetUserId: string;
  delta: number;
  reason: string;
  actorEmail: string;
}) {
  return adminAdjustCredits({
    userId: params.targetUserId,
    delta: params.delta,
    adminEmail: params.actorEmail,
    reason: params.reason,
  });
}
