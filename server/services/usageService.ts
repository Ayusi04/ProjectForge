import crypto from 'node:crypto';
import {
  getBillingRepository,
  getCurrentPeriodKey,
  type SubscriptionPlanRecord,
  type UsageRecord,
} from './billingStore.ts';
import { consumeCredits, getUserCreditBalance } from './creditService.ts';
import { getActiveSubscription, getPlanById } from './subscriptionService.ts';

export interface UsageWarning {
  metric: string;
  severity: 'warning' | 'exceeded';
  percent: number;
  message: string;
}

export interface UsageSummaryReport {
  periodKey: string;
  plan: SubscriptionPlanRecord;
  usage: UsageRecord;
  credits: {
    balance: number;
    monthlyAllowance: number;
    usedThisPeriod: number;
  };
  percentages: {
    credits: number;
    cloudMinutes: number;
    storageMb: number;
    deployments: number;
    projects: number;
  };
  warnings: UsageWarning[];
}

export async function getOrCreateMonthlyUsage(
  userId: string,
  periodKey = getCurrentPeriodKey()
): Promise<UsageRecord> {
  const repo = getBillingRepository();
  const existing = await repo.getUsageRecord(userId, periodKey);
  if (existing) return existing;

  return repo.insertOrGetUsageRecord({
    id: crypto.randomUUID(),
    userId,
    periodKey,
    aiTokens: 0,
    aiGenerations: 0,
    aiProviderUsage: {},
    cloudExecutionMinutes: 0,
    workspaceHours: 0,
    storageMb: 0,
    deploymentsCount: 0,
    projectCount: 0,
    updatedAt: new Date().toISOString(),
  });
}

export async function getUsageHistory(userId: string): Promise<UsageRecord[]> {
  return getBillingRepository().listUsageRecords(userId);
}

export async function getUsageSummaryWithWarnings(
  userId: string,
  userEmail = ''
): Promise<UsageSummaryReport> {
  const sub = await getActiveSubscription(userId, userEmail);
  const [plan, usage, credits] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId),
    getUserCreditBalance(userId),
  ]);

  const usedCredits = Math.max(0, credits.monthlyAllowance - credits.balance);
  const pct = (used: number, limit: number) =>
    limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  const percentages = {
    credits: pct(usedCredits, credits.monthlyAllowance),
    cloudMinutes: pct(usage.cloudExecutionMinutes, plan.cloudExecutionMinutes),
    storageMb: pct(usage.storageMb, plan.storageLimitMb),
    deployments: pct(usage.deploymentsCount, plan.maxDeploymentsPerMonth),
    projects: pct(usage.projectCount, plan.maxProjects),
  };

  const warnings: UsageWarning[] = [];
  const checkWarn = (metric: string, p: number, label: string) => {
    if (p >= 100) {
      warnings.push({
        metric,
        severity: 'exceeded',
        percent: p,
        message: `${label} limit reached (100%). Upgrade your plan to unlock additional capacity.`,
      });
    } else if (p >= 80) {
      warnings.push({
        metric,
        severity: 'warning',
        percent: p,
        message: `${label} is at ${p}% of your monthly ${plan.name} plan allowance.`,
      });
    }
  };

  checkWarn('credits', percentages.credits, 'AI Credits');
  checkWarn('cloudMinutes', percentages.cloudMinutes, 'Cloud Execution Minutes');
  checkWarn('storageMb', percentages.storageMb, 'Storage Consumption');
  checkWarn('deployments', percentages.deployments, 'Monthly Deployments');
  checkWarn('projects', percentages.projects, 'Project Count');

  return {
    periodKey: usage.periodKey,
    plan,
    usage,
    credits: {
      balance: credits.balance,
      monthlyAllowance: credits.monthlyAllowance,
      usedThisPeriod: usedCredits,
    },
    percentages,
    warnings,
  };
}

export async function assertCanUseAi(
  userId: string,
  modelId: string,
  providerId: string
): Promise<void> {
  const sub = await getActiveSubscription(userId);
  const plan = await getPlanById(sub.planId);

  if (!plan.allowedAiProviders.includes(providerId)) {
    throw Object.assign(
      new Error(
        `AI provider "${providerId}" is not included in your ${plan.name} plan. Upgrade to Starter or Pro to enable multi-provider AI routing.`
      ),
      { status: 403, code: 'PLAN_PROVIDER_RESTRICTED' }
    );
  }

  if (
    plan.allowedAiModels.length > 0 &&
    !plan.allowedAiModels.includes(modelId) &&
    plan.tier === 'FREE'
  ) {
    throw Object.assign(
      new Error(
        `Model "${modelId}" requires Starter or Pro plan. Switch to a Gemini base model or upgrade your subscription.`
      ),
      { status: 403, code: 'PLAN_MODEL_RESTRICTED' }
    );
  }

  const credits = await getUserCreditBalance(userId);
  if (credits.balance < 1) {
    throw Object.assign(
      new Error(
        `You have used all ${credits.monthlyAllowance} AI credits for this billing period. Upgrade your plan on the Pricing page to continue generating.`
      ),
      { status: 402, code: 'USAGE_LIMIT_EXCEEDED' }
    );
  }
}

export async function recordAiUsage(params: {
  userId: string;
  modelId: string;
  providerId: string;
  inputChars: number;
  outputChars: number;
  actualInputTokens?: number;
  actualOutputTokens?: number;
  actualTotalTokens?: number;
  usageSource?: 'provider' | 'estimated';
}): Promise<{
  inputTokens: number;
  outputTokens: number;
  estimatedTokens: number;
  creditsDeducted: number;
  usageSource: 'provider' | 'estimated';
}> {
  const repo = getBillingRepository();
  const usage = await getOrCreateMonthlyUsage(params.userId);

  const hasProviderUsage =
    params.usageSource === 'provider' &&
    (typeof params.actualInputTokens === 'number' ||
      typeof params.actualOutputTokens === 'number' ||
      typeof params.actualTotalTokens === 'number');

  let inputTokens: number;
  let outputTokens: number;
  let totalTokens: number;
  let usageSource: 'provider' | 'estimated';

  if (hasProviderUsage) {
    inputTokens = Math.max(0, Math.floor(params.actualInputTokens ?? 0));
    outputTokens = Math.max(0, Math.floor(params.actualOutputTokens ?? 0));
    totalTokens = Math.max(
      1,
      inputTokens + outputTokens,
      typeof params.actualTotalTokens === 'number'
        ? Math.floor(params.actualTotalTokens)
        : inputTokens + outputTokens
    );
    usageSource = 'provider';
  } else {
    inputTokens = Math.max(1, Math.ceil(Math.max(0, params.inputChars) / 4));
    outputTokens = Math.max(0, Math.ceil(Math.max(0, params.outputChars) / 4));
    totalTokens = Math.max(25, Math.ceil((Math.max(0, params.inputChars) + Math.max(0, params.outputChars)) / 4));
    usageSource = 'estimated';
  }

  const creditsCost = Math.max(1, Math.min(20, Math.ceil(totalTokens / 500)));

  const prevProvider = usage.aiProviderUsage[params.providerId] ?? { tokens: 0, generations: 0 };
  const nextProviderUsage = {
    ...usage.aiProviderUsage,
    [params.providerId]: {
      tokens: prevProvider.tokens + totalTokens,
      generations: prevProvider.generations + 1,
    },
  };

  await repo.updateUsageRecord(usage.id, {
    aiTokens: usage.aiTokens + totalTokens,
    aiGenerations: usage.aiGenerations + 1,
    aiProviderUsage: nextProviderUsage,
    updatedAt: new Date().toISOString(),
  });

  // Deduct credits safely (cap deduction at available balance if a single stream slightly exceeded remaining credits)
  const current = await getUserCreditBalance(params.userId);
  const actualDeduct = Math.min(current.balance, creditsCost);
  if (actualDeduct > 0) {
    await consumeCredits({
      userId: params.userId,
      amount: actualDeduct,
      kind: 'ai_usage',
      referenceId: params.modelId,
      description: `AI generation via ${params.modelId} (${usageSource === 'provider' ? '' : '~'}${totalTokens} tokens)`,
    });
  }

  return {
    inputTokens,
    outputTokens,
    estimatedTokens: totalTokens,
    creditsDeducted: actualDeduct,
    usageSource,
  };
}

export async function assertCanUseCloud(userId: string): Promise<void> {
  const sub = await getActiveSubscription(userId);
  const [plan, usage] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId),
  ]);

  if (usage.cloudExecutionMinutes >= plan.cloudExecutionMinutes) {
    throw Object.assign(
      new Error(
        `Monthly cloud execution limit (${plan.cloudExecutionMinutes} mins on ${plan.name} plan) reached. Upgrade your subscription for additional sandbox minutes.`
      ),
      { status: 402, code: 'CLOUD_LIMIT_EXCEEDED' }
    );
  }
}

export async function recordCloudUsage(
  userId: string,
  minutes: number,
  workspaceHoursDelta = 0
): Promise<void> {
  const repo = getBillingRepository();
  const usage = await getOrCreateMonthlyUsage(userId);
  const safeMinutes = Math.max(0.1, Number(minutes.toFixed(2)));
  const nextMinutes = Number((usage.cloudExecutionMinutes + safeMinutes).toFixed(2));
  const nextHours = Number(
    (usage.workspaceHours + (workspaceHoursDelta > 0 ? workspaceHoursDelta : safeMinutes / 60)).toFixed(2)
  );
  await repo.updateUsageRecord(usage.id, {
    cloudExecutionMinutes: nextMinutes,
    workspaceHours: nextHours,
    updatedAt: new Date().toISOString(),
  });
}

export async function assertCanCreateProject(userId: string, currentCount: number): Promise<void> {
  const repo = getBillingRepository();
  const sub = await getActiveSubscription(userId);
  const [plan, usage] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId),
  ]);

  await repo.updateUsageRecord(usage.id, {
    projectCount: Math.max(0, Math.floor(currentCount)),
    updatedAt: new Date().toISOString(),
  });

  if (currentCount >= plan.maxProjects) {
    throw Object.assign(
      new Error(
        `Your ${plan.name} plan allows up to ${plan.maxProjects} active projects. Upgrade to create more workspaces.`
      ),
      { status: 403, code: 'PROJECT_LIMIT_EXCEEDED' }
    );
  }
}

export async function syncProjectMetrics(params: {
  userId: string;
  projectCount?: number;
  storageMb?: number;
}): Promise<UsageRecord> {
  const repo = getBillingRepository();
  const usage = await getOrCreateMonthlyUsage(params.userId);
  const patch: Partial<UsageRecord> = {
    updatedAt: new Date().toISOString(),
  };
  if (typeof params.projectCount === 'number' && Number.isFinite(params.projectCount)) {
    patch.projectCount = Math.max(0, Math.floor(params.projectCount));
  }
  if (typeof params.storageMb === 'number' && Number.isFinite(params.storageMb)) {
    patch.storageMb = Math.max(0, Number(params.storageMb.toFixed(2)));
  }
  return repo.updateUsageRecord(usage.id, patch);
}

export async function assertAndRecordDeployment(userId: string): Promise<UsageRecord> {
  const repo = getBillingRepository();
  const sub = await getActiveSubscription(userId);
  const [plan, usage] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId),
  ]);

  if (usage.deploymentsCount >= plan.maxDeploymentsPerMonth) {
    throw Object.assign(
      new Error(
        `Monthly deployment limit (${plan.maxDeploymentsPerMonth} on ${plan.name} plan) reached. Upgrade to deploy more builds.`
      ),
      { status: 403, code: 'DEPLOYMENT_LIMIT_EXCEEDED' }
    );
  }

  return repo.updateUsageRecord(usage.id, {
    deploymentsCount: usage.deploymentsCount + 1,
    updatedAt: new Date().toISOString(),
  });
}
