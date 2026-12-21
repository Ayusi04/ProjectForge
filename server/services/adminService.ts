import {
  assertBillingWritesAllowed,
  trackBillingOperation,
} from '../middleware/billingWriteQuiesce.ts';
import {
  getBillingRepository,
  getCurrentPeriodKey,
  type AdminRoleType,
  type PlanId,
  type SubscriptionPlanRecord,
} from './billingStore.ts';
import { adminAdjustCredits, getUserCreditBalance } from './creditService.ts';
import { getPaymentProvidersStatus } from './paymentService.ts';
import { getSecurityEvents } from './securityMiddleware.ts';

export async function getAdminAnalyticsOverview() {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();

  const [adminRoles, allSubs, plans, periodUsage, payments, invoices] = await Promise.all([
    repo.listAdminRoles(),
    repo.listSubscriptions(),
    repo.listPlans(),
    repo.listUsageRecords(undefined, periodKey),
    repo.listPayments(undefined, 100),
    repo.listInvoices(undefined, 100),
  ]);

  const totalUsers = adminRoles.length;
  const activeSubs = allSubs.filter((s) => s.status === 'active');

  const distribution: Record<string, number> = {
    FREE: 0,
    STARTER: 0,
    PRO: 0,
    ENTERPRISE: 0,
  };

  let monthlyRecurringRevenueCents = 0;

  for (const sub of activeSubs) {
    const plan = plans.find((p) => p.id === sub.planId);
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

  const totalAiTokens = periodUsage.reduce((acc, u) => acc + u.aiTokens, 0);
  const totalAiGenerations = periodUsage.reduce((acc, u) => acc + u.aiGenerations, 0);
  const totalCloudMinutes = Number(
    periodUsage.reduce((acc, u) => acc + u.cloudExecutionMinutes, 0).toFixed(2)
  );
  const totalStorageMb = Number(
    periodUsage.reduce((acc, u) => acc + u.storageMb, 0).toFixed(2)
  );

  const succeededPayments = payments.filter((p) => p.status === 'succeeded');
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
    payments,
    invoices,
    plans,
    paymentProviders: getPaymentProvidersStatus(),
    securityEvents: getSecurityEvents(),
  };
}

export async function listUsersForAdmin() {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();

  const [adminRoles, allSubs, plans, periodUsage] = await Promise.all([
    repo.listAdminRoles(),
    repo.listSubscriptions(),
    repo.listPlans(),
    repo.listUsageRecords(undefined, periodKey),
  ]);

  return Promise.all(
    adminRoles.map(async (u) => {
      const sub = allSubs.find((s) => s.userId === u.userId && s.status === 'active');
      const plan = plans.find((p) => p.id === (sub?.planId ?? 'free'));
      const credits = await getUserCreditBalance(u.userId);
      const usage = periodUsage.find((rec) => rec.userId === u.userId);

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
    })
  );
}

export async function updateUserAdminRole(params: {
  targetUserId: string;
  nextRole: AdminRoleType;
  actorUserId: string;
  actorEmail: string;
}) {
  assertBillingWritesAllowed('updateUserAdminRole');
  return trackBillingOperation('update_user_admin_role', async () => {
    const repo = getBillingRepository();
    const target = await repo.getAdminRole(params.targetUserId);
    if (!target) {
      throw Object.assign(new Error('Target user not found.'), { status: 404 });
    }

    if (target.userId === params.actorUserId && params.nextRole === 'user') {
      throw Object.assign(new Error('Administrators cannot revoke their own admin role.'), {
        status: 400,
      });
    }

    return repo.upsertAdminRole({
      ...target,
      role: params.nextRole,
      grantedBy: params.actorEmail,
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function updatePlanLimitsByAdmin(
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
): Promise<SubscriptionPlanRecord> {
  assertBillingWritesAllowed('updatePlanLimitsByAdmin');
  return trackBillingOperation('update_plan_limits', async () => {
    const repo = getBillingRepository();
    const existing = await repo.getPlanById(planId);
    if (!existing) {
      throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
    }

    const plan: SubscriptionPlanRecord = { ...existing };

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
    return repo.updatePlan(planId, plan);
  });
}

export async function adjustCreditsByAdmin(params: {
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
