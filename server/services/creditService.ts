import crypto from 'node:crypto';
import {
  commitBillingState,
  getBillingState,
  getCurrentPeriodKey,
  getDefaultPlans,
  type CreditBalanceRecord,
  type CreditTransactionRecord,
} from './billingStore.ts';

export function getUserCreditBalance(userId: string): CreditBalanceRecord {
  const state = getBillingState();
  const periodKey = getCurrentPeriodKey();
  const activeSub = state.userSubscriptions.find(
    (s) => s.userId === userId && s.status === 'active'
  );
  const plan =
    state.subscriptionPlans.find((p) => p.id === (activeSub?.planId ?? 'free')) ??
    getDefaultPlans()[0];

  let record = state.creditBalances.find((c) => c.userId === userId);
  const now = new Date().toISOString();

  if (!record) {
    record = {
      userId,
      balance: plan.monthlyAiCredits,
      monthlyAllowance: plan.monthlyAiCredits,
      periodKey,
      updatedAt: now,
    };
    state.creditBalances.push(record);
    state.creditTransactions.unshift({
      id: `ctx_${crypto.randomUUID()}`,
      userId,
      delta: plan.monthlyAiCredits,
      balanceAfter: plan.monthlyAiCredits,
      kind: 'plan_grant',
      referenceId: activeSub?.id ?? null,
      description: `${plan.name} monthly AI credit allowance (${periodKey})`,
      createdAt: now,
    });
    commitBillingState();
    return record;
  }

  // Monthly rollover reset
  if (record.periodKey !== periodKey) {
    record.balance = plan.monthlyAiCredits;
    record.monthlyAllowance = plan.monthlyAiCredits;
    record.periodKey = periodKey;
    record.updatedAt = now;
    state.creditTransactions.unshift({
      id: `ctx_${crypto.randomUUID()}`,
      userId,
      delta: plan.monthlyAiCredits,
      balanceAfter: plan.monthlyAiCredits,
      kind: 'plan_grant',
      referenceId: activeSub?.id ?? null,
      description: `Monthly credit renewal for ${plan.name} (${periodKey})`,
      createdAt: now,
    });
    commitBillingState();
  }

  return record;
}

export function grantPlanCredits(
  userId: string,
  monthlyAllowance: number,
  referenceId: string | null,
  description: string
): CreditBalanceRecord {
  const state = getBillingState();
  const periodKey = getCurrentPeriodKey();
  const now = new Date().toISOString();
  const safeAllowance = Math.max(0, Math.floor(monthlyAllowance));

  let record = state.creditBalances.find((c) => c.userId === userId);
  if (!record) {
    record = {
      userId,
      balance: safeAllowance,
      monthlyAllowance: safeAllowance,
      periodKey,
      updatedAt: now,
    };
    state.creditBalances.push(record);
  } else {
    record.balance = Math.max(record.balance, safeAllowance);
    record.monthlyAllowance = safeAllowance;
    record.periodKey = periodKey;
    record.updatedAt = now;
  }

  state.creditTransactions.unshift({
    id: `ctx_${crypto.randomUUID()}`,
    userId,
    delta: safeAllowance,
    balanceAfter: record.balance,
    kind: 'plan_grant',
    referenceId,
    description,
    createdAt: now,
  });

  commitBillingState();
  return record;
}

export function consumeCredits(params: {
  userId: string;
  amount: number;
  kind: 'ai_usage' | 'cloud_usage';
  referenceId: string | null;
  description: string;
}): CreditBalanceRecord {
  const state = getBillingState();
  const record = getUserCreditBalance(params.userId);
  const amount = Math.max(1, Math.ceil(params.amount));

  if (record.balance < amount) {
    throw Object.assign(
      new Error(
        `Insufficient AI credits (${record.balance} remaining, ${amount} required). Upgrade your plan on the Pricing page to continue.`
      ),
      { status: 402, code: 'INSUFFICIENT_CREDITS' }
    );
  }

  const now = new Date().toISOString();
  record.balance -= amount;
  record.updatedAt = now;

  state.creditTransactions.unshift({
    id: `ctx_${crypto.randomUUID()}`,
    userId: params.userId,
    delta: -amount,
    balanceAfter: record.balance,
    kind: params.kind,
    referenceId: params.referenceId,
    description: params.description,
    createdAt: now,
  });

  commitBillingState();
  return record;
}

export function adminAdjustCredits(params: {
  userId: string;
  delta: number;
  adminEmail: string;
  reason: string;
}): CreditBalanceRecord {
  const state = getBillingState();
  const record = getUserCreditBalance(params.userId);
  const delta = Math.trunc(params.delta);
  if (!Number.isFinite(delta) || delta === 0) {
    throw Object.assign(new Error('Credit adjustment delta must be a non-zero integer.'), {
      status: 400,
    });
  }

  const nextBalance = Math.max(0, record.balance + delta);
  const actualDelta = nextBalance - record.balance;
  const now = new Date().toISOString();

  record.balance = nextBalance;
  record.updatedAt = now;

  state.creditTransactions.unshift({
    id: `ctx_${crypto.randomUUID()}`,
    userId: params.userId,
    delta: actualDelta,
    balanceAfter: nextBalance,
    kind: 'admin_adjustment',
    referenceId: params.adminEmail,
    description: params.reason.trim() || `Administrator credit adjustment by ${params.adminEmail}`,
    createdAt: now,
  });

  commitBillingState();
  return record;
}

export function getCreditHistory(userId: string): CreditTransactionRecord[] {
  const state = getBillingState();
  return state.creditTransactions.filter((tx) => tx.userId === userId).slice(0, 50);
}
