import crypto from 'node:crypto';
import {
  getBillingRepository,
  getCurrentPeriodKey,
  getDefaultPlans,
  type CreditBalanceRecord,
  type CreditTransactionRecord,
} from './billingStore.ts';

export async function getUserCreditBalance(userId: string): Promise<CreditBalanceRecord> {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();
  const [activeSub, plans, existing] = await Promise.all([
    repo.getActiveSubscription(userId),
    repo.listPlans(),
    repo.getCreditBalance(userId),
  ]);

  const plan =
    plans.find((p) => p.id === (activeSub?.planId ?? 'free')) ?? getDefaultPlans()[0];
  const now = new Date().toISOString();

  if (!existing) {
    const initial: CreditBalanceRecord = {
      userId,
      balance: plan.monthlyAiCredits,
      monthlyAllowance: plan.monthlyAiCredits,
      periodKey,
      updatedAt: now,
    };
    const { created, record } = await repo.insertCreditBalanceIfMissing(initial);
    if (created) {
      await repo.insertCreditTransaction({
        id: crypto.randomUUID(),
        userId,
        delta: plan.monthlyAiCredits,
        balanceAfter: plan.monthlyAiCredits,
        kind: 'plan_grant',
        referenceId: activeSub?.id ?? null,
        description: `${plan.name} monthly AI credit allowance (${periodKey})`,
        createdAt: now,
      });
    }
    return record;
  }

  // Monthly rollover reset (atomic conditional check on old periodKey)
  if (existing.periodKey !== periodKey) {
    const rolloverNext: CreditBalanceRecord = {
      userId,
      balance: plan.monthlyAiCredits,
      monthlyAllowance: plan.monthlyAiCredits,
      periodKey,
      updatedAt: now,
    };
    const { updated, record } = await repo.rolloverCreditBalanceIfPeriodMatches(
      userId,
      existing.periodKey,
      rolloverNext
    );
    if (updated) {
      await repo.insertCreditTransaction({
        id: crypto.randomUUID(),
        userId,
        delta: plan.monthlyAiCredits,
        balanceAfter: plan.monthlyAiCredits,
        kind: 'plan_grant',
        referenceId: activeSub?.id ?? null,
        description: `Monthly credit renewal for ${plan.name} (${periodKey})`,
        createdAt: now,
      });
    }
    return record;
  }

  return existing;
}

export async function grantPlanCredits(
  userId: string,
  monthlyAllowance: number,
  referenceId: string | null,
  description: string
): Promise<CreditBalanceRecord> {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();
  const now = new Date().toISOString();
  const safeAllowance = Math.max(0, Math.floor(monthlyAllowance));

  const existing = await repo.getCreditBalance(userId);
  const nextBalance = existing ? Math.max(existing.balance, safeAllowance) : safeAllowance;
  const saved = await repo.upsertCreditBalance({
    userId,
    balance: nextBalance,
    monthlyAllowance: safeAllowance,
    periodKey,
    updatedAt: now,
  });

  await repo.insertCreditTransaction({
    id: crypto.randomUUID(),
    userId,
    delta: safeAllowance,
    balanceAfter: saved.balance,
    kind: 'plan_grant',
    referenceId,
    description,
    createdAt: now,
  });

  return saved;
}

export async function consumeCredits(params: {
  userId: string;
  amount: number;
  kind: 'ai_usage' | 'cloud_usage';
  referenceId: string | null;
  description: string;
}): Promise<CreditBalanceRecord> {
  const repo = getBillingRepository();
  const current = await getUserCreditBalance(params.userId);
  const amount = Math.max(1, Math.ceil(params.amount));

  if (current.balance < amount) {
    throw Object.assign(
      new Error(
        `Insufficient AI credits (${current.balance} remaining, ${amount} required). Upgrade your plan on the Pricing page to continue.`
      ),
      { status: 402, code: 'INSUFFICIENT_CREDITS' }
    );
  }

  const now = new Date().toISOString();
  const { deducted, record } = await repo.conditionalDeductCredits(params.userId, amount, now);
  if (!deducted || !record) {
    const remaining = record?.balance ?? 0;
    throw Object.assign(
      new Error(
        `Insufficient AI credits (${remaining} remaining, ${amount} required). Upgrade your plan on the Pricing page to continue.`
      ),
      { status: 402, code: 'INSUFFICIENT_CREDITS' }
    );
  }

  await repo.insertCreditTransaction({
    id: crypto.randomUUID(),
    userId: params.userId,
    delta: -amount,
    balanceAfter: record.balance,
    kind: params.kind,
    referenceId: params.referenceId,
    description: params.description,
    createdAt: now,
  });

  return record;
}

export async function adminAdjustCredits(params: {
  userId: string;
  delta: number;
  adminEmail: string;
  reason: string;
}): Promise<CreditBalanceRecord> {
  const repo = getBillingRepository();
  const current = await getUserCreditBalance(params.userId);
  const delta = Math.trunc(params.delta);
  if (!Number.isFinite(delta) || delta === 0) {
    throw Object.assign(new Error('Credit adjustment delta must be a non-zero integer.'), {
      status: 400,
    });
  }

  const nextBalance = Math.max(0, current.balance + delta);
  const actualDelta = nextBalance - current.balance;
  const now = new Date().toISOString();

  const updated = await repo.upsertCreditBalance({
    userId: current.userId,
    balance: nextBalance,
    monthlyAllowance: current.monthlyAllowance,
    periodKey: current.periodKey,
    updatedAt: now,
  });

  await repo.insertCreditTransaction({
    id: crypto.randomUUID(),
    userId: params.userId,
    delta: actualDelta,
    balanceAfter: updated.balance,
    kind: 'admin_adjustment',
    referenceId: params.adminEmail,
    description: params.reason.trim() || `Administrator credit adjustment by ${params.adminEmail}`,
    createdAt: now,
  });

  return updated;
}

export async function getCreditHistory(userId: string): Promise<CreditTransactionRecord[]> {
  return getBillingRepository().listCreditTransactions(userId, 50);
}
