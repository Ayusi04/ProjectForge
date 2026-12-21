import crypto from 'node:crypto';
import { redactSensitiveTokens } from '../aiProviders.ts';
import {
  assertBillingWritesAllowed,
  shouldEnforceBillingReadOnly,
  trackBillingOperation,
  withBillingWriteAdmission,
} from '../middleware/billingWriteQuiesce.ts';
import {
  getBillingRepository,
  getCurrentPeriodKey,
  type AiCreditReservationEndpoint,
  type ExtendAiCreditReservationResult,
  type ReconcilePendingAiSettlementsResult,
  type ReleaseAiCreditReservationResult,
  type ReserveAiCreditsResult,
  type SettleAiUsageResult,
  type SubscriptionPlanRecord,
  type UsageRecord,
} from './billingStore.ts';
import { getUserCreditBalance } from './creditService.ts';
import { getActiveSubscription, getPlanById } from './subscriptionService.ts';

const IDEMPOTENCY_KEY_PRINTABLE_REGEX = /^[\x21-\x7E]{1,128}$/;

export function getAiReservationTtlSeconds(): number {
  const raw = Number(process.env['AI_CREDIT_RESERVATION_TTL_SECONDS'] ?? 600);
  if (!Number.isFinite(raw)) return 600;
  return Math.min(1800, Math.max(60, Math.floor(raw)));
}

export function computeAiCreditsCost(totalTokens: number): number {
  return Math.max(1, Math.min(20, Math.ceil(Math.max(1, Math.floor(totalTokens)) / 500)));
}

export function computeAiReserveCredits(estimatedInputChars: number): number {
  const safeChars = Math.max(0, Number.isFinite(estimatedInputChars) ? estimatedInputChars : 0);
  const estimatedInputTokens = Math.max(1, Math.ceil(safeChars / 4));
  return computeAiCreditsCost(estimatedInputTokens);
}

export function computeAdaptiveMaxOutputTokens(
  balanceBeforeReserve: number,
  estimatedInputChars: number
): number | undefined {
  if (!Number.isFinite(balanceBeforeReserve) || balanceBeforeReserve >= 20) {
    return undefined;
  }
  const estimatedInputTokens = Math.max(1, Math.ceil(Math.max(0, estimatedInputChars) / 4));
  const affordableTotalTokens = Math.max(0, Math.floor(balanceBeforeReserve)) * 500;
  return Math.max(256, affordableTotalTokens - estimatedInputTokens);
}

export function resolveRequestIdempotencyKey(
  userId: string,
  rawHeader: unknown
):
  | { ok: true; requestId: string; clientProvided: boolean }
  | { ok: false; code: 'INVALID_IDEMPOTENCY_KEY'; message: string } {
  if (rawHeader === undefined) {
    return { ok: true, requestId: crypto.randomUUID(), clientProvided: false };
  }
  if (Array.isArray(rawHeader) || typeof rawHeader !== 'string') {
    return {
      ok: false,
      code: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Idempotency-Key header must be a single non-empty printable ASCII string (max 128 chars).',
    };
  }
  const trimmed = rawHeader.trim();
  if (!IDEMPOTENCY_KEY_PRINTABLE_REGEX.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Idempotency-Key header must be a single non-empty printable ASCII string (max 128 chars).',
    };
  }
  const digest = crypto.createHash('sha256').update(`${userId}\0${trimmed}`).digest('hex');
  return { ok: true, requestId: `u_${digest}`, clientProvided: true };
}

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

  if (shouldEnforceBillingReadOnly()) {
    return {
      id: `readonly-usage-${userId}-${periodKey}`,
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
  }

  return trackBillingOperation('monthly_usage_init', () =>
    repo.insertOrGetUsageRecord({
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
    })
  );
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

export async function assertAiPlanAccess(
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
}

export async function assertCanUseAi(
  userId: string,
  modelId: string,
  providerId: string
): Promise<void> {
  await assertAiPlanAccess(userId, modelId, providerId);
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

export async function reserveAiCreditsForRequest(params: {
  userId: string;
  requestId: string;
  endpoint: AiCreditReservationEndpoint;
  modelId: string;
  providerId: string;
  reserveAmount: number;
  ttlSeconds?: number;
}): Promise<ReserveAiCreditsResult> {
  assertBillingWritesAllowed('reserveAiCreditsForRequest');
  return trackBillingOperation('ai_credit_reserve', async () => {
    const repo = getBillingRepository();
    const balance = await getUserCreditBalance(params.userId);
    const periodKey = balance.periodKey || getCurrentPeriodKey();
    const ttlSeconds = params.ttlSeconds ?? getAiReservationTtlSeconds();

    const res = await repo.reserveAiCredits({
      userId: params.userId,
      requestId: params.requestId,
      endpoint: params.endpoint,
      periodKey,
      modelId: params.modelId,
      providerId: params.providerId,
      reserveAmount: Math.max(1, Math.min(20, Math.floor(params.reserveAmount))),
      ttlSeconds,
    });

    if (!res.ok) {
      if (res.code === 'INSUFFICIENT_CREDITS') {
        throw Object.assign(
          new Error(
            `Insufficient AI credits (${res.balance ?? 0} remaining, ${res.requiredCredits ?? params.reserveAmount} required). Upgrade your plan on the Pricing page to continue.`
          ),
          { status: 402, code: 'INSUFFICIENT_CREDITS' }
        );
      }
      if (res.code === 'RESERVATION_OWNERSHIP_MISMATCH') {
        throw Object.assign(new Error('Reservation ownership mismatch.'), {
          status: 409,
          code: res.code,
        });
      }
      throw Object.assign(
        new Error(`Unable to reserve AI credits (${res.code || 'BILLING_ERROR'}).`),
        { status: 500, code: res.code || 'RESERVATION_FAILED' }
      );
    }

    return res;
  });
}

export async function extendAiCreditReservationForRequest(params: {
  userId: string;
  requestId: string;
  ttlSeconds?: number;
}): Promise<ExtendAiCreditReservationResult> {
  return trackBillingOperation('ai_reservation_heartbeat', () => {
    const repo = getBillingRepository();
    return repo.extendAiCreditReservation(
      params.userId,
      params.requestId,
      params.ttlSeconds ?? getAiReservationTtlSeconds()
    );
  });
}

export function normalizeAiTokenUsage(params: {
  inputChars: number;
  outputChars: number;
  actualInputTokens?: number;
  actualOutputTokens?: number;
  actualTotalTokens?: number;
  usageSource?: 'provider' | 'estimated';
  preserveExactTokenCounts?: boolean;
}): {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  creditsCost: number;
  usageSource: 'provider' | 'estimated';
} {
  if (
    params.preserveExactTokenCounts &&
    typeof params.actualInputTokens === 'number' &&
    typeof params.actualOutputTokens === 'number' &&
    typeof params.actualTotalTokens === 'number'
  ) {
    const inputTokens = Math.max(0, Math.floor(params.actualInputTokens));
    const outputTokens = Math.max(0, Math.floor(params.actualOutputTokens));
    const totalTokens = Math.max(1, inputTokens + outputTokens, Math.floor(params.actualTotalTokens));
    const usageSource: 'provider' | 'estimated' =
      params.usageSource === 'provider' ? 'provider' : 'estimated';
    return {
      inputTokens,
      outputTokens,
      totalTokens,
      creditsCost: computeAiCreditsCost(totalTokens),
      usageSource,
    };
  }

  const hasProviderUsage =
    params.usageSource === 'provider' &&
    (typeof params.actualInputTokens === 'number' ||
      typeof params.actualOutputTokens === 'number' ||
      typeof params.actualTotalTokens === 'number');

  const safeInputChars = Math.max(0, Number.isFinite(params.inputChars) ? params.inputChars : 0);
  const safeOutputChars = Math.max(0, Number.isFinite(params.outputChars) ? params.outputChars : 0);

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
    const hasReliableInputTokens =
      typeof params.actualInputTokens === 'number' &&
      Number.isFinite(params.actualInputTokens) &&
      params.actualInputTokens >= 0;
    inputTokens = hasReliableInputTokens
      ? Math.max(1, Math.floor(params.actualInputTokens!))
      : Math.max(1, Math.ceil(safeInputChars / 4));
    outputTokens = Math.max(0, Math.ceil(safeOutputChars / 4));
    totalTokens = Math.max(
      25,
      inputTokens + outputTokens,
      ...(hasReliableInputTokens ? [] : [Math.ceil((safeInputChars + safeOutputChars) / 4)])
    );
    usageSource = 'estimated';
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    creditsCost: computeAiCreditsCost(totalTokens),
    usageSource,
  };
}

export async function settleAiUsageForRequest(params: {
  userId: string;
  requestId: string;
  periodKey: string | null;
  modelId: string;
  providerId: string;
  inputChars: number;
  outputChars: number;
  actualInputTokens?: number;
  actualOutputTokens?: number;
  actualTotalTokens?: number;
  usageSource?: 'provider' | 'estimated';
  preserveExactTokenCounts?: boolean;
}): Promise<{
  inputTokens: number;
  outputTokens: number;
  estimatedTokens: number;
  creditsDeducted: number;
  unbilledShortfall: number;
  wasLateSettlement: boolean;
  usageSource: 'provider' | 'estimated';
  settlement: SettleAiUsageResult;
}> {
  return trackBillingOperation('ai_usage_settlement', async () => {
    const repo = getBillingRepository();
    const normalized = normalizeAiTokenUsage(params);

    const res = await repo.settleAiUsage({
      userId: params.userId,
      requestId: params.requestId,
      periodKey: params.periodKey,
      modelId: params.modelId,
      providerId: params.providerId,
      inputTokens: normalized.inputTokens,
      outputTokens: normalized.outputTokens,
      totalTokens: normalized.totalTokens,
      usageSource: normalized.usageSource,
      creditsCost: normalized.creditsCost,
    });

    if (!res.ok) {
      const conflictCodes = new Set([
        'SETTLEMENT_PAYLOAD_MISMATCH',
        'LEDGER_IDEMPOTENCY_CONFLICT',
        'LEDGER_IDEMPOTENCY_OWNERSHIP_MISMATCH',
        'RESERVATION_OWNERSHIP_MISMATCH',
        'RESERVATION_METADATA_MISMATCH',
        'RESERVATION_PERIOD_MISMATCH',
      ]);
      throw Object.assign(
        new Error(`AI usage settlement failed (${res.code || 'BILLING_ERROR'}).`),
        {
          status: conflictCodes.has(res.code || '') ? 409 : 500,
          code: res.code || 'SETTLEMENT_FAILED',
        }
      );
    }

    if ((res.unbilledShortfall ?? 0) > 0 || res.wasLateSettlement) {
      console.warn('[ProjectForge][Billing] Non-standard AI credit settlement recorded', {
        userId: params.userId,
        requestId: params.requestId,
        modelId: params.modelId,
        providerId: params.providerId,
        creditsDeducted: res.creditsDeducted ?? 0,
        unbilledShortfall: res.unbilledShortfall ?? 0,
        wasLateSettlement: Boolean(res.wasLateSettlement),
        idempotent: Boolean(res.idempotent),
      });
    }

    return {
      inputTokens: res.inputTokens ?? normalized.inputTokens,
      outputTokens: res.outputTokens ?? normalized.outputTokens,
      estimatedTokens: res.totalTokens ?? normalized.totalTokens,
      creditsDeducted: res.creditsDeducted ?? 0,
      unbilledShortfall: res.unbilledShortfall ?? 0,
      wasLateSettlement: Boolean(res.wasLateSettlement),
      usageSource: res.usageSource ?? normalized.usageSource,
      settlement: res,
    };
  });
}

export async function preserveAiReservationSettlementPendingForRequest(params: {
  userId: string;
  requestId: string;
  periodKey: string | null;
  modelId: string;
  providerId: string;
  inputChars: number;
  outputChars: number;
  actualInputTokens?: number;
  actualOutputTokens?: number;
  actualTotalTokens?: number;
  usageSource?: 'provider' | 'estimated';
  preserveExactTokenCounts?: boolean;
  error: unknown;
}): Promise<{
  markedPending: boolean;
  status: string;
  creditsCost: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usageSource: 'provider' | 'estimated';
  errorMessage: string;
}> {
  return trackBillingOperation('ai_settlement_recovery', async () => {
    const repo = getBillingRepository();
    const normalized = normalizeAiTokenUsage(params);
    const rawMsg =
      params.error instanceof Error
        ? params.error.message
        : typeof params.error === 'string'
          ? params.error
          : 'AI usage settlement failed.';
    const safeErrorMessage = redactSensitiveTokens(rawMsg).slice(0, 500) || 'settlement_failed';

    let markedPending = false;
    let status = 'reserved';

    if (typeof repo.markAiReservationSettlementPending === 'function') {
      try {
        const res = await repo.markAiReservationSettlementPending({
          userId: params.userId,
          requestId: params.requestId,
          modelId: params.modelId,
          providerId: params.providerId,
          inputTokens: normalized.inputTokens,
          outputTokens: normalized.outputTokens,
          totalTokens: normalized.totalTokens,
          usageSource: normalized.usageSource,
          errorMessage: safeErrorMessage,
        });
        markedPending = Boolean(res.markedPending);
        status = res.status ?? (markedPending ? 'settlement_pending' : 'reserved');
      } catch (markErr) {
        console.error(
          '[ProjectForge][Billing] Failed to mark AI reservation settlement_pending; keeping reservation held',
          {
            userId: params.userId,
            requestId: params.requestId,
            error: redactSensitiveTokens(
              markErr instanceof Error ? markErr.message : String(markErr)
            ),
          }
        );
      }
    }

    if (!markedPending && status === 'reserved') {
      try {
        const ext = await repo.extendAiCreditReservation(params.userId, params.requestId, 1800);
        if (ext.status) {
          status = ext.status;
        }
      } catch {
        // Best-effort TTL extension on pre-migration DB; never release when generation occurred.
      }
    }

    console.error('[ProjectForge][Billing] AI credit settlement failed — reservation preserved for reconciliation', {
      userId: params.userId,
      requestId: params.requestId,
      periodKey: params.periodKey,
      modelId: params.modelId,
      providerId: params.providerId,
      inputTokens: normalized.inputTokens,
      outputTokens: normalized.outputTokens,
      totalTokens: normalized.totalTokens,
      usageSource: normalized.usageSource,
      creditsCost: normalized.creditsCost,
      markedPending,
      reservationStatus: status,
      error: safeErrorMessage,
    });

    return {
      markedPending,
      status,
      creditsCost: normalized.creditsCost,
      inputTokens: normalized.inputTokens,
      outputTokens: normalized.outputTokens,
      totalTokens: normalized.totalTokens,
      usageSource: normalized.usageSource,
      errorMessage: safeErrorMessage,
    };
  });
}

export async function reconcilePendingAiSettlements(params?: {
  userId?: string | null;
  limit?: number;
}): Promise<ReconcilePendingAiSettlementsResult> {
  return withBillingWriteAdmission('ai_settlement_reconciliation', async () => {
    const repo = getBillingRepository();
    if (typeof repo.reconcilePendingAiSettlements !== 'function') {
      return {
        ok: false,
        reconciledCount: 0,
        failedCount: 0,
        skippedCount: 0,
        processedIds: [],
        code: 'RECONCILIATION_NOT_SUPPORTED',
      };
    }
    return repo.reconcilePendingAiSettlements(params?.userId ?? null, params?.limit ?? 50);
  });
}

export async function releaseAiCreditReservationForRequest(params: {
  userId: string;
  requestId: string;
  reason: string;
}): Promise<ReleaseAiCreditReservationResult> {
  return trackBillingOperation('ai_reservation_release', async () => {
    const repo = getBillingRepository();
    const res = await repo.releaseAiCreditReservation(
      params.userId,
      params.requestId,
      params.reason
    );
    if (!res.ok) {
      throw Object.assign(
        new Error(`Failed to release AI credit reservation (${res.code || 'BILLING_ERROR'}).`),
        {
          status: res.code === 'RESERVATION_OWNERSHIP_MISMATCH' ? 409 : 500,
          code: res.code || 'RELEASE_FAILED',
        }
      );
    }
    return res;
  });
}

/**
 * Atomic wrapper for legacy callers: executes reserve -> settle (fail-closed, no legacy fallback).
 */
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
  const requestId = crypto.randomUUID();
  const normalized = normalizeAiTokenUsage(params);
  const reservation = await reserveAiCreditsForRequest({
    userId: params.userId,
    requestId,
    endpoint: 'legacy',
    modelId: params.modelId,
    providerId: params.providerId,
    reserveAmount: 1,
  });

  const settled = await settleAiUsageForRequest({
    userId: params.userId,
    requestId,
    periodKey: reservation.periodKey ?? null,
    modelId: params.modelId,
    providerId: params.providerId,
    inputChars: params.inputChars,
    outputChars: params.outputChars,
    actualInputTokens: normalized.usageSource === 'provider' ? normalized.inputTokens : undefined,
    actualOutputTokens: normalized.usageSource === 'provider' ? normalized.outputTokens : undefined,
    actualTotalTokens: normalized.usageSource === 'provider' ? normalized.totalTokens : undefined,
    usageSource: normalized.usageSource,
  });

  return {
    inputTokens: settled.inputTokens,
    outputTokens: settled.outputTokens,
    estimatedTokens: settled.estimatedTokens,
    creditsDeducted: settled.creditsDeducted,
    usageSource: settled.usageSource,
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
  assertBillingWritesAllowed('recordCloudUsage');
  if (!Number.isFinite(minutes) || !Number.isFinite(workspaceHoursDelta)) {
    throw Object.assign(new Error('Cloud usage delta must be a finite number.'), {
      status: 400,
      code: 'INVALID_CLOUD_USAGE_DELTA',
    });
  }
  return trackBillingOperation('cloud_usage_record', async () => {
    const repo = getBillingRepository();
    const periodKey = getCurrentPeriodKey();
    const res = await repo.incrementCloudUsageAtomic(userId, periodKey, minutes, workspaceHoursDelta);
    if (!res.ok) {
      throw Object.assign(
        new Error(`Cloud usage update failed (${res.code || 'BILLING_ERROR'}).`),
        {
          status: res.code === 'INVALID_CLOUD_USAGE_DELTA' ? 400 : 500,
          code: res.code || 'CLOUD_USAGE_FAILED',
        }
      );
    }
  });
}

export async function assertCanCreateProject(userId: string, currentCount: number): Promise<void> {
  assertBillingWritesAllowed('assertCanCreateProject');
  return trackBillingOperation('check_project_quota', async () => {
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
  });
}

export async function syncProjectMetrics(params: {
  userId: string;
  projectCount?: number;
  storageMb?: number;
}): Promise<UsageRecord> {
  assertBillingWritesAllowed('syncProjectMetrics');
  return trackBillingOperation('sync_project_metrics', async () => {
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
  });
}

export async function assertAndRecordDeployment(userId: string): Promise<UsageRecord> {
  assertBillingWritesAllowed('assertAndRecordDeployment');
  return trackBillingOperation('record_deployment', async () => {
    const repo = getBillingRepository();
    const sub = await getActiveSubscription(userId);
    const plan = await getPlanById(sub.planId);
    const periodKey = getCurrentPeriodKey();

    const res = await repo.assertAndRecordDeploymentAtomic(
      userId,
      periodKey,
      plan.maxDeploymentsPerMonth
    );
    if (!res.ok) {
      if (res.code === 'DEPLOYMENT_LIMIT_EXCEEDED') {
        throw Object.assign(
          new Error(
            `Monthly deployment limit (${plan.maxDeploymentsPerMonth} on ${plan.name} plan) reached. Upgrade to deploy more builds.`
          ),
          { status: 403, code: 'DEPLOYMENT_LIMIT_EXCEEDED' }
        );
      }
      throw Object.assign(
        new Error(`Deployment quota enforcement failed (${res.code || 'BILLING_ERROR'}).`),
        { status: 500, code: res.code || 'DEPLOYMENT_QUOTA_FAILED' }
      );
    }

    const latest = await repo.getUsageRecord(userId, periodKey);
    return (
      latest ?? {
        id: res.id || '',
        userId,
        periodKey,
        aiTokens: 0,
        aiGenerations: 0,
        aiProviderUsage: {},
        cloudExecutionMinutes: 0,
        workspaceHours: 0,
        storageMb: 0,
        deploymentsCount: res.deploymentsCount ?? 0,
        projectCount: 0,
        updatedAt: res.updatedAt ?? new Date().toISOString(),
      }
    );
  });
}
