import crypto from 'node:crypto';
import {
  commitBillingState,
  getBillingState,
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

export function getOrCreateMonthlyUsage(userId: string, periodKey = getCurrentPeriodKey()): UsageRecord {
  const state = getBillingState();
  let record = state.usageRecords.find((u) => u.userId === userId && u.periodKey === periodKey);
  if (!record) {
    record = {
      id: `usg_${crypto.randomUUID()}`,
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
    };
    state.usageRecords.push(record);
    commitBillingState();
  }
  return record;
}

export function getUsageHistory(userId: string): UsageRecord[] {
  const state = getBillingState();
  return state.usageRecords
    .filter((u) => u.userId === userId)
    .sort((a, b) => (a.periodKey < b.periodKey ? 1 : -1));
}

export function getUsageSummaryWithWarnings(userId: string, userEmail = ''): UsageSummaryReport {
  const sub = getActiveSubscription(userId, userEmail);
  const plan = getPlanById(sub.planId);
  const usage = getOrCreateMonthlyUsage(userId);
  const credits = getUserCreditBalance(userId);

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

export function assertCanUseAi(userId: string, modelId: string, providerId: string): void {
  const sub = getActiveSubscription(userId);
  const plan = getPlanById(sub.planId);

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

  const credits = getUserCreditBalance(userId);
  if (credits.balance < 1) {
    throw Object.assign(
      new Error(
        `You have used all ${credits.monthlyAllowance} AI credits for this billing period. Upgrade your plan on the Pricing page to continue generating.`
      ),
      { status: 402, code: 'USAGE_LIMIT_EXCEEDED' }
    );
  }
}

export function recordAiUsage(params: {
  userId: string;
  modelId: string;
  providerId: string;
  inputChars: number;
  outputChars: number;
}) {
  const usage = getOrCreateMonthlyUsage(params.userId);
  const estimatedTokens = Math.max(25, Math.ceil((params.inputChars + params.outputChars) / 4));
  const creditsCost = Math.max(1, Math.min(20, Math.ceil(estimatedTokens / 500)));

  usage.aiTokens += estimatedTokens;
  usage.aiGenerations += 1;
  const prevProvider = usage.aiProviderUsage[params.providerId] ?? { tokens: 0, generations: 0 };
  usage.aiProviderUsage[params.providerId] = {
    tokens: prevProvider.tokens + estimatedTokens,
    generations: prevProvider.generations + 1,
  };
  usage.updatedAt = new Date().toISOString();

  // Deduct credits safely (cap deduction at available balance if a single stream slightly exceeded remaining credits)
  const current = getUserCreditBalance(params.userId);
  const actualDeduct = Math.min(current.balance, creditsCost);
  if (actualDeduct > 0) {
    consumeCredits({
      userId: params.userId,
      amount: actualDeduct,
      kind: 'ai_usage',
      referenceId: params.modelId,
      description: `AI generation via ${params.modelId} (~${estimatedTokens} tokens)`,
    });
  } else {
    commitBillingState();
  }

  return { estimatedTokens, creditsDeducted: actualDeduct };
}

export function assertCanUseCloud(userId: string): void {
  const sub = getActiveSubscription(userId);
  const plan = getPlanById(sub.planId);
  const usage = getOrCreateMonthlyUsage(userId);

  if (usage.cloudExecutionMinutes >= plan.cloudExecutionMinutes) {
    throw Object.assign(
      new Error(
        `Monthly cloud execution limit (${plan.cloudExecutionMinutes} mins on ${plan.name} plan) reached. Upgrade your subscription for additional sandbox minutes.`
      ),
      { status: 402, code: 'CLOUD_LIMIT_EXCEEDED' }
    );
  }
}

export function recordCloudUsage(userId: string, minutes: number, workspaceHoursDelta = 0): void {
  const usage = getOrCreateMonthlyUsage(userId);
  const safeMinutes = Math.max(0.1, Number(minutes.toFixed(2)));
  usage.cloudExecutionMinutes = Number((usage.cloudExecutionMinutes + safeMinutes).toFixed(2));
  usage.workspaceHours = Number(
    (usage.workspaceHours + (workspaceHoursDelta > 0 ? workspaceHoursDelta : safeMinutes / 60)).toFixed(2)
  );
  usage.updatedAt = new Date().toISOString();
  commitBillingState();
}

export function assertCanCreateProject(userId: string, currentCount: number): void {
  const sub = getActiveSubscription(userId);
  const plan = getPlanById(sub.planId);
  const usage = getOrCreateMonthlyUsage(userId);
  usage.projectCount = Math.max(0, Math.floor(currentCount));
  usage.updatedAt = new Date().toISOString();
  commitBillingState();

  if (currentCount >= plan.maxProjects) {
    throw Object.assign(
      new Error(
        `Your ${plan.name} plan allows up to ${plan.maxProjects} active projects. Upgrade to create more workspaces.`
      ),
      { status: 403, code: 'PROJECT_LIMIT_EXCEEDED' }
    );
  }
}

export function syncProjectMetrics(params: {
  userId: string;
  projectCount?: number;
  storageMb?: number;
}): UsageRecord {
  const usage = getOrCreateMonthlyUsage(params.userId);
  if (typeof params.projectCount === 'number' && Number.isFinite(params.projectCount)) {
    usage.projectCount = Math.max(0, Math.floor(params.projectCount));
  }
  if (typeof params.storageMb === 'number' && Number.isFinite(params.storageMb)) {
    usage.storageMb = Math.max(0, Number(params.storageMb.toFixed(2)));
  }
  usage.updatedAt = new Date().toISOString();
  commitBillingState();
  return usage;
}

export function assertAndRecordDeployment(userId: string): UsageRecord {
  const sub = getActiveSubscription(userId);
  const plan = getPlanById(sub.planId);
  const usage = getOrCreateMonthlyUsage(userId);

  if (usage.deploymentsCount >= plan.maxDeploymentsPerMonth) {
    throw Object.assign(
      new Error(
        `Monthly deployment limit (${plan.maxDeploymentsPerMonth} on ${plan.name} plan) reached. Upgrade to deploy more builds.`
      ),
      { status: 403, code: 'DEPLOYMENT_LIMIT_EXCEEDED' }
    );
  }

  usage.deploymentsCount += 1;
  usage.updatedAt = new Date().toISOString();
  commitBillingState();
  return usage;
}
