import crypto from 'node:crypto';
import {
  assertBillingWritesAllowed,
  shouldEnforceBillingReadOnly,
  trackBillingOperation,
} from '../middleware/billingWriteQuiesce.ts';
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

  // During billing maintenance, read-only balance checks must NEVER initialize balances,
  // execute monthly rollovers, or append credit_transactions ledger rows.
  if (shouldEnforceBillingReadOnly()) {
    if (existing) return existing;
    return {
      userId,
      balance: 0,
      monthlyAllowance: plan.monthlyAiCredits,
      periodKey,
      updatedAt: now,
    };
  }

  if (!existing) {
    return trackBillingOperation('credit_balance_init', async () => {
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
    });
  }

  // Monthly rollover reset (atomic conditional check on old periodKey)
  if (existing.periodKey !== periodKey) {
    return trackBillingOperation('credit_balance_rollover', async () => {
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
    });
  }

  return existing;
}

export async function grantPlanCredits(
  userId: string,
  monthlyAllowance: number,
  referenceId: string | null,
  description: string,
  idempotencyKey?: string | null
): Promise<CreditBalanceRecord> {
  assertBillingWritesAllowed('grantPlanCredits');
  return trackBillingOperation('grant_plan_credits', async () => {
    const repo = getBillingRepository();
    const periodKey = getCurrentPeriodKey();
    const safeAllowance = Math.max(0, Math.floor(monthlyAllowance));
    const resolvedKey =
      idempotencyKey !== undefined
        ? idempotencyKey
        : referenceId
          ? `plan_grant:${referenceId}:${periodKey}`
          : null;

    const result = await repo.adjustUserCreditsAtomic({
      userId,
      mode: 'floor_grant',
      amount: safeAllowance,
      kind: 'plan_grant',
      referenceId,
      description,
      monthlyAllowance: safeAllowance,
      periodKey,
      idempotencyKey: resolvedKey,
    });

    if (!result.ok) {
      throw Object.assign(new Error(`Plan credit grant failed (${result.code || 'BILLING_ERROR'}).`), {
        status: result.code === 'IDEMPOTENCY_KEY_OWNERSHIP_MISMATCH' ? 409 : 500,
        code: result.code || 'CREDIT_GRANT_FAILED',
      });
    }

    return {
      userId,
      balance: result.balance ?? safeAllowance,
      monthlyAllowance: result.monthlyAllowance ?? safeAllowance,
      periodKey: result.periodKey ?? periodKey,
      updatedAt: result.updatedAt ?? new Date().toISOString(),
    };
  });
}

export async function consumeCredits(params: {
  userId: string;
  amount: number;
  kind: 'ai_usage' | 'cloud_usage';
  referenceId: string | null;
  description: string;
}): Promise<CreditBalanceRecord> {
  assertBillingWritesAllowed('consumeCredits');
  return trackBillingOperation('consume_credits', async () => {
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
  });
}

export async function adminAdjustCredits(params: {
  userId: string;
  delta: number;
  adminEmail: string;
  reason: string;
  idempotencyKey?: string | null;
}): Promise<CreditBalanceRecord> {
  assertBillingWritesAllowed('adminAdjustCredits');
  return trackBillingOperation('admin_adjust_credits', async () => {
    const repo = getBillingRepository();
    const delta = Math.trunc(params.delta);
    if (!Number.isFinite(delta) || delta === 0) {
      throw Object.assign(new Error('Credit adjustment delta must be a non-zero integer.'), {
        status: 400,
      });
    }

    const current = await getUserCreditBalance(params.userId);
    const result = await repo.adjustUserCreditsAtomic({
      userId: current.userId,
      mode: 'delta',
      amount: delta,
      kind: 'admin_adjustment',
      referenceId: params.adminEmail,
      description: params.reason.trim() || `Administrator credit adjustment by ${params.adminEmail}`,
      monthlyAllowance: current.monthlyAllowance,
      periodKey: current.periodKey,
      idempotencyKey: params.idempotencyKey ?? null,
    });

    if (!result.ok) {
      const status =
        result.code === 'IDEMPOTENCY_KEY_OWNERSHIP_MISMATCH'
          ? 409
          : result.code === 'INVALID_AMOUNT' || result.code === 'RESERVED_IDEMPOTENCY_NAMESPACE'
            ? 400
            : 500;
      throw Object.assign(
        new Error(`Credit adjustment failed (${result.code || 'BILLING_ERROR'}).`),
        { status, code: result.code || 'CREDIT_ADJUSTMENT_FAILED' }
      );
    }

    return {
      userId: current.userId,
      balance: result.balance ?? current.balance,
      monthlyAllowance: result.monthlyAllowance ?? current.monthlyAllowance,
      periodKey: result.periodKey ?? current.periodKey,
      updatedAt: result.updatedAt ?? new Date().toISOString(),
    };
  });
}

export async function getCreditHistory(userId: string): Promise<CreditTransactionRecord[]> {
  return getBillingRepository().listCreditTransactions(userId, 50);
}
