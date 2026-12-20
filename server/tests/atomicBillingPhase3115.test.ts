import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import type { GoogleGenAI } from '@google/genai';
import { createApp } from '../../server.ts';
import type { GeminiInteractionsClient } from '../aiProviders.ts';
import {
  createInMemoryAtomicBillingMethods,
  getBillingRepository,
  getCurrentPeriodKey,
  getDefaultPlans,
  setBillingRepositoryForTests,
  type AdminRoleRecord,
  type AiCreditReservationRecord,
  type BillingEventRecord,
  type BillingRepository,
  type CreditBalanceRecord,
  type CreditTransactionRecord,
  type InvoiceRecord,
  type PaymentRecord,
  type SubscriptionPlanRecord,
  type UsageRecord,
  type UserSubscriptionRecord,
} from '../services/billingStore.ts';
import { grantPlanCredits, getUserCreditBalance } from '../services/creditService.ts';
import {
  computeAdaptiveMaxOutputTokens,
  computeAiCreditsCost,
  computeAiReserveCredits,
  resolveRequestIdempotencyKey,
} from '../services/usageService.ts';

function createFreshTestBillingRepo() {
  const plans: SubscriptionPlanRecord[] = getDefaultPlans().map((p) => ({ ...p }));
  const adminRoles = new Map<string, AdminRoleRecord>();
  const subscriptions: UserSubscriptionRecord[] = [];
  const payments: PaymentRecord[] = [];
  const invoices: InvoiceRecord[] = [];
  const usageRecords: UsageRecord[] = [];
  const creditBalances = new Map<string, CreditBalanceRecord>();
  const creditTransactions: CreditTransactionRecord[] = [];
  const billingEvents: BillingEventRecord[] = [];
  const aiCreditReservations: AiCreditReservationRecord[] = [];

  const atomic = createInMemoryAtomicBillingMethods({
    getUsageRecords: () => usageRecords,
    getCreditBalance: (userId) => creditBalances.get(userId) ?? null,
    setCreditBalance: (record) => {
      creditBalances.set(record.userId, record);
    },
    getCreditTransactions: () => creditTransactions,
    getReservations: () => aiCreditReservations,
  });

  const repo: BillingRepository = {
    isPersistentDb: true,
    async listPlans() {
      return plans.map((p) => ({ ...p }));
    },
    async getPlanById(planId) {
      const found = plans.find((p) => p.id === planId);
      return found ? { ...found } : null;
    },
    async updatePlan(planId, updated) {
      const idx = plans.findIndex((p) => p.id === planId);
      if (idx === -1) throw Object.assign(new Error('Plan not found'), { status: 404 });
      plans[idx] = { ...updated };
      return { ...updated };
    },
    async listAdminRoles() {
      return Array.from(adminRoles.values());
    },
    async getAdminRole(userId) {
      return adminRoles.get(userId) ?? null;
    },
    async upsertAdminRole(record) {
      adminRoles.set(record.userId, { ...record });
      return { ...record };
    },
    async listSubscriptions(userId) {
      return (userId ? subscriptions.filter((s) => s.userId === userId) : subscriptions).map((s) => ({
        ...s,
      }));
    },
    async getActiveSubscription(userId) {
      return (
        subscriptions.find(
          (s) => s.userId === userId && (s.status === 'active' || s.status === 'trialing')
        ) ?? null
      );
    },
    async getSubscriptionById(id) {
      return subscriptions.find((s) => s.id === id) ?? null;
    },
    async insertSubscription(sub) {
      subscriptions.unshift({ ...sub });
      return { ...sub };
    },
    async cancelActiveSubscriptions(userId, canceledAt) {
      for (const s of subscriptions) {
        if (s.userId === userId && s.status === 'active') {
          s.status = 'canceled';
          s.canceledAt = canceledAt;
          s.updatedAt = canceledAt;
        }
      }
    },
    async updateSubscription(id, patch) {
      const sub = subscriptions.find((s) => s.id === id);
      if (!sub) throw Object.assign(new Error('Sub not found'), { status: 404 });
      Object.assign(sub, patch);
      return { ...sub };
    },
    async listPayments(userId, limit = 100) {
      return (userId ? payments.filter((p) => p.userId === userId) : payments).slice(0, limit);
    },
    async getPaymentById(id) {
      return payments.find((p) => p.id === id) ?? null;
    },
    async findPaymentByOrderOrSession(provider, orderOrSessionId) {
      return (
        payments.find(
          (p) =>
            p.provider === provider &&
            (p.providerOrderOrSessionId === orderOrSessionId || p.id === orderOrSessionId)
        ) ?? null
      );
    },
    async findPaymentByProviderPaymentId(provider, providerPaymentId) {
      return (
        payments.find((p) => p.provider === provider && p.providerPaymentId === providerPaymentId) ??
        null
      );
    },
    async insertPayment(payment) {
      payments.unshift({ ...payment });
      return { ...payment };
    },
    async updatePayment(id, patch) {
      const pay = payments.find((p) => p.id === id);
      if (!pay) throw Object.assign(new Error('Payment not found'), { status: 404 });
      Object.assign(pay, patch);
      return { ...pay };
    },
    async listInvoices(userId, limit = 100) {
      return (userId ? invoices.filter((i) => i.userId === userId) : invoices).slice(0, limit);
    },
    async getInvoiceById(id) {
      return invoices.find((i) => i.id === id) ?? null;
    },
    async getInvoiceByPaymentId(paymentId) {
      return invoices.find((i) => i.paymentId === paymentId) ?? null;
    },
    async countInvoices() {
      return invoices.length;
    },
    async insertInvoice(invoice) {
      invoices.unshift({ ...invoice });
      return { ...invoice };
    },
    async markInvoicesRefundedByPaymentId(paymentId) {
      for (const inv of invoices) {
        if (inv.paymentId === paymentId) inv.status = 'refunded';
      }
    },
    async listUsageRecords(userId, periodKey) {
      return usageRecords.filter(
        (u) => (!userId || u.userId === userId) && (!periodKey || u.periodKey === periodKey)
      );
    },
    async getUsageRecord(userId, periodKey) {
      return usageRecords.find((u) => u.userId === userId && u.periodKey === periodKey) ?? null;
    },
    async insertOrGetUsageRecord(record) {
      const existing = usageRecords.find(
        (u) => u.userId === record.userId && u.periodKey === record.periodKey
      );
      if (existing) return existing;
      usageRecords.push({ ...record });
      return { ...record };
    },
    async updateUsageRecord(id, patch) {
      const rec = usageRecords.find((u) => u.id === id);
      if (!rec) throw Object.assign(new Error('Usage not found'), { status: 404 });
      Object.assign(rec, patch);
      return { ...rec };
    },
    async getCreditBalance(userId) {
      return creditBalances.get(userId) ?? null;
    },
    async insertCreditBalanceIfMissing(record) {
      const existing = creditBalances.get(record.userId);
      if (existing) return { created: false, record: existing };
      creditBalances.set(record.userId, { ...record });
      return { created: true, record: { ...record } };
    },
    async upsertCreditBalance(record) {
      creditBalances.set(record.userId, { ...record });
      return { ...record };
    },
    async rolloverCreditBalanceIfPeriodMatches(userId, previousPeriodKey, nextRecord) {
      const existing = creditBalances.get(userId);
      if (!existing || existing.periodKey !== previousPeriodKey) {
        return { updated: false, record: existing ?? nextRecord };
      }
      creditBalances.set(userId, { ...nextRecord });
      return { updated: true, record: { ...nextRecord } };
    },
    async conditionalDeductCredits(userId, amount, updatedAt) {
      const existing = creditBalances.get(userId) ?? null;
      if (!existing || existing.balance < amount) {
        return { deducted: false, record: existing };
      }
      const next = { ...existing, balance: existing.balance - amount, updatedAt };
      creditBalances.set(userId, next);
      return { deducted: true, record: next };
    },
    async insertCreditTransaction(tx) {
      creditTransactions.unshift({ ...tx });
      return { ...tx };
    },
    async listCreditTransactions(userId, limit = 50) {
      return creditTransactions.filter((t) => t.userId === userId).slice(0, limit);
    },
    async getBillingEventByEventId(eventId) {
      return billingEvents.find((e) => e.eventId === eventId) ?? null;
    },
    async insertBillingEventIdempotent(evt) {
      const existing = billingEvents.find((e) => e.eventId === evt.eventId);
      if (existing) return { inserted: false, event: existing };
      billingEvents.unshift({ ...evt });
      return { inserted: true, event: { ...evt } };
    },
    ...atomic,
  };

  return {
    repo,
    usageRecords,
    creditBalances,
    creditTransactions,
    aiCreditReservations,
  };
}

async function seedUserWithCredits(
  repo: BillingRepository,
  userId: string,
  balance: number,
  options?: { email?: string; role?: 'user' | 'admin'; planId?: 'free' | 'starter' | 'pro' }
) {
  const now = new Date().toISOString();
  const periodKey = getCurrentPeriodKey();
  const email = options?.email ?? `user-${userId.slice(0, 8)}@projectforge.test`;
  await repo.upsertAdminRole({
    userId,
    email,
    displayName: email.split('@')[0]!,
    role: options?.role ?? 'user',
    grantedBy: 'test',
    createdAt: now,
    updatedAt: now,
  });
  await repo.insertSubscription({
    id: crypto.randomUUID(),
    userId,
    userEmail: email,
    planId: options?.planId ?? 'pro',
    billingCycle: 'monthly',
    status: 'active',
    provider: 'internal',
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: now,
    updatedAt: now,
  });
  await repo.upsertCreditBalance({
    userId,
    balance,
    monthlyAllowance: Math.max(100, balance),
    periodKey,
    updatedAt: now,
  });
  return { userId, email, periodKey };
}

function createFakeStreamingGeminiClient(options: {
  chunks: string[];
  usage?: { total_input_tokens?: number; total_output_tokens?: number; total_tokens?: number };
  delayMs?: number;
  throwError?: Error;
  onCreate?: (params: Record<string, unknown>) => void;
}): GeminiInteractionsClient {
  return {
    interactions: {
      async create(params: Record<string, unknown>) {
        options.onCreate?.(params);
        if (options.delayMs) {
          await new Promise((r) => setTimeout(r, options.delayMs));
        }
        if (options.throwError) {
          throw options.throwError;
        }
        async function* gen() {
          for (const chunk of options.chunks) {
            yield {
              event_type: 'content.delta',
              delta: { type: 'text', text: chunk },
            };
          }
          if (options.usage) {
            yield {
              event_type: 'interaction.completed',
              interaction: { usage: options.usage },
            };
          }
        }
        return gen();
      },
    },
  } as unknown as GeminiInteractionsClient;
}

function createFakeModelsOverride(options: {
  text?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  throwError?: Error;
  delayMs?: number;
  onGenerate?: (params: Record<string, unknown>) => void;
}): Pick<GoogleGenAI, 'models'> {
  return {
    models: {
      async generateContent(params: Record<string, unknown>) {
        options.onGenerate?.(params);
        if (options.delayMs) {
          await new Promise((r) => setTimeout(r, options.delayMs));
        }
        if (options.throwError) {
          throw options.throwError;
        }
        return {
          text:
            options.text ??
            JSON.stringify({
              migrationName: 'add_notes_table',
              explanation: 'Adds a notes table with RLS enabled.',
              sqlMigration:
                'CREATE TABLE IF NOT EXISTS public.notes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), body text NOT NULL); ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;',
              tables: [
                {
                  name: 'notes',
                  schema: 'public',
                  rlsEnabled: true,
                  columns: [
                    { name: 'id', type: 'uuid', nullable: false, isPrimary: true },
                    { name: 'body', type: 'text', nullable: false },
                  ],
                },
              ],
            }),
          usageMetadata: options.usageMetadata,
        };
      },
    },
  } as unknown as Pick<GoogleGenAI, 'models'>;
}

async function withHttpServer(
  opts: {
    geminiClientOverride?: GeminiInteractionsClient;
    geminiModelsOverride?: Pick<GoogleGenAI, 'models'>;
    users?: Record<string, { userId: string; email: string; role: 'user' | 'admin' }>;
  },
  fn: (baseUrl: string) => Promise<void>
) {
  const tokenMap = opts.users ?? {};
  const app = createApp({
    geminiClientOverride: opts.geminiClientOverride,
    geminiModelsOverride: opts.geminiModelsOverride,
    aiRateLimit: { windowMs: 60_000, maxRequests: 100 },
    verifyToken: async (token) => {
      const matched = tokenMap[token];
      if (!matched) return null;
      return {
        userId: matched.userId,
        email: matched.email,
        role: matched.role,
        emailConfirmed: true,
      };
    },
    resolveUserRole: async (claims) => {
      const matched = Object.values(tokenMap).find((u) => u.userId === claims.userId);
      return matched?.role ?? 'user';
    },
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('1. Phase 3.1.15 SQL migration contains additive schema, strict bounds, all 8 RPCs, and locked-down grants', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261220_atomic_ai_credit_enforcement.sql'),
    'utf8'
  );

  assert.match(sql, /^[\s\S]*\bBEGIN;/);
  assert.match(sql, /\bCOMMIT;\s*$/);
  assert.ok(!/\bDROP\s+TABLE\b/i.test(sql));
  assert.ok(!/\bDROP\s+COLUMN\b/i.test(sql));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.ai_credit_reservations'));
  assert.ok(sql.includes('ai_credit_reservations_deny_client'));
  assert.match(sql, /USING\s*\(false\)\s+WITH CHECK\s*\(false\)/);
  assert.ok(sql.includes('unbilled_shortfall INTEGER NOT NULL DEFAULT 0'));
  assert.ok(sql.includes('CONSTRAINT chk_ai_res_settled_cost_range CHECK'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS idempotency_key TEXT'));
  assert.ok(sql.includes('idx_credit_tx_idempotency_key'));
  assert.ok(sql.includes('SETTLEMENT_PAYLOAD_MISMATCH'));
  assert.ok(sql.includes('LEDGER_IDEMPOTENCY_CONFLICT'));
  assert.ok(sql.includes('RESERVATION_PERIOD_MISMATCH'));
  assert.ok(sql.includes('RESERVATION_OWNERSHIP_MISMATCH'));
  assert.ok(sql.includes('FOR UPDATE SKIP LOCKED'));
  assert.ok(sql.includes('pg_advisory_xact_lock'));
  assert.ok(!/INSERT INTO public\.credit_transactions[\s\S]{0,400}ON CONFLICT\s+DO\s+NOTHING/i.test(sql));

  const rpcs = [
    'public.reserve_ai_credits',
    'public.extend_ai_credit_reservation',
    'public.settle_ai_usage',
    'public.release_ai_credit_reservation',
    'public.reap_expired_ai_reservations',
    'public.adjust_user_credits',
    'public.increment_cloud_usage',
    'public.assert_and_record_deployment',
  ];
  for (const fnName of rpcs) {
    assert.ok(sql.includes(`CREATE OR REPLACE FUNCTION ${fnName}(`), `Missing RPC ${fnName}`);
    assert.ok(
      sql.includes(`REVOKE ALL ON FUNCTION ${fnName}(`),
      `Missing REVOKE ALL on ${fnName}`
    );
    assert.ok(
      sql.includes(`GRANT EXECUTE ON FUNCTION ${fnName}(`),
      `Missing GRANT EXECUTE on ${fnName}`
    );
  }
  assert.ok(sql.includes('SECURITY DEFINER'));
  assert.ok(sql.includes('SET search_path = public'));
  assert.ok(sql.includes('FROM PUBLIC, anon, authenticated'));
  assert.ok(sql.includes('TO service_role'));
});

test('2. Adaptive reservation, credits cost bounds, and Idempotency-Key namespacing helpers', () => {
  assert.strictEqual(computeAiCreditsCost(1), 1);
  assert.strictEqual(computeAiCreditsCost(500), 1);
  assert.strictEqual(computeAiCreditsCost(501), 2);
  assert.strictEqual(computeAiCreditsCost(100_000), 20);

  assert.strictEqual(computeAiReserveCredits(0), 1);
  assert.strictEqual(computeAiReserveCredits(2000), 1);
  assert.strictEqual(computeAiReserveCredits(4000), 2);
  assert.strictEqual(computeAiReserveCredits(1_000_000), 20);

  assert.strictEqual(computeAdaptiveMaxOutputTokens(20, 100), undefined);
  assert.strictEqual(computeAdaptiveMaxOutputTokens(5, 4000), 1500);
  assert.strictEqual(computeAdaptiveMaxOutputTokens(1, 2000), 256);

  const userA = crypto.randomUUID();
  const userB = crypto.randomUUID();
  const kA = resolveRequestIdempotencyKey(userA, '  req-123  ');
  const kB = resolveRequestIdempotencyKey(userB, 'req-123');
  assert.ok(kA.ok && kB.ok);
  assert.ok(kA.requestId.startsWith('u_'));
  assert.notStrictEqual(kA.requestId, kB.requestId);

  const kRepeat = resolveRequestIdempotencyKey(userA, 'req-123');
  assert.ok(kRepeat.ok);
  assert.strictEqual(kA.requestId, kRepeat.requestId);

  assert.strictEqual(resolveRequestIdempotencyKey(userA, 'has space').ok, false);
  assert.strictEqual(resolveRequestIdempotencyKey(userA, '').ok, false);
  assert.strictEqual(resolveRequestIdempotencyKey(userA, ['a', 'b']).ok, false);
  assert.strictEqual(resolveRequestIdempotencyKey(userA, 'x'.repeat(129)).ok, false);
});

test('3. Concurrent reserveAiCredits prevents double-spend and enforces balance ceiling', async () => {
  const { repo } = createFreshTestBillingRepo();
  setBillingRepositoryForTests(repo);
  try {
    const user1 = await seedUserWithCredits(repo, crypto.randomUUID(), 1);
    const results1 = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        repo.reserveAiCredits({
          userId: user1.userId,
          requestId: `req-bal1-${i}`,
          endpoint: 'ai_chat',
          periodKey: user1.periodKey,
          modelId: 'gemini-4-hydrogen',
          providerId: 'gemini',
          reserveAmount: 1,
          ttlSeconds: 600,
        })
      )
    );
    assert.strictEqual(results1.filter((r) => r.ok).length, 1);
    assert.strictEqual(
      results1.filter((r) => !r.ok && r.code === 'INSUFFICIENT_CREDITS').length,
      4
    );
    assert.strictEqual((await repo.getCreditBalance(user1.userId))?.balance, 0);

    const user2 = await seedUserWithCredits(repo, crypto.randomUUID(), 5);
    const results2 = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        repo.reserveAiCredits({
          userId: user2.userId,
          requestId: `req-bal5-${i}`,
          endpoint: 'ai_chat',
          periodKey: user2.periodKey,
          modelId: 'gemini-4-hydrogen',
          providerId: 'gemini',
          reserveAmount: 1,
          ttlSeconds: 600,
        })
      )
    );
    assert.strictEqual(results2.filter((r) => r.ok).length, 5);
    assert.strictEqual(
      results2.filter((r) => !r.ok && r.code === 'INSUFFICIENT_CREDITS').length,
      3
    );
    assert.strictEqual((await repo.getCreditBalance(user2.userId))?.balance, 0);
  } finally {
    setBillingRepositoryForTests(null);
  }
});

test('4. Concurrent settleAiUsage across providers loses zero increments and enforces idempotency/payload consistency', async () => {
  const { repo, creditTransactions } = createFreshTestBillingRepo();
  setBillingRepositoryForTests(repo);
  try {
    const user = await seedUserWithCredits(repo, crypto.randomUUID(), 50);

    // Reserve 10 requests across gemini and openai
    const reqs = Array.from({ length: 10 }, (_, i) => ({
      requestId: `multi-${i}`,
      providerId: i % 2 === 0 ? 'gemini' : 'openai',
      modelId: i % 2 === 0 ? 'gemini-4-hydrogen' : 'gpt-4o-mini',
    }));
    for (const r of reqs) {
      const res = await repo.reserveAiCredits({
        userId: user.userId,
        requestId: r.requestId,
        endpoint: 'ai_chat',
        periodKey: user.periodKey,
        modelId: r.modelId,
        providerId: r.providerId,
        reserveAmount: 1,
        ttlSeconds: 600,
      });
      assert.strictEqual(res.ok, true);
    }

    const settled = await Promise.all(
      reqs.map((r) =>
        repo.settleAiUsage({
          userId: user.userId,
          requestId: r.requestId,
          periodKey: user.periodKey,
          modelId: r.modelId,
          providerId: r.providerId,
          inputTokens: 200,
          outputTokens: 300,
          totalTokens: 500,
          usageSource: 'provider',
          creditsCost: 1,
        })
      )
    );
    assert.ok(settled.every((s) => s.ok && s.creditsDeducted === 1));

    const usage = await repo.getUsageRecord(user.userId, user.periodKey);
    assert.ok(usage);
    assert.strictEqual(usage.aiGenerations, 10);
    assert.strictEqual(usage.aiTokens, 5000);
    assert.strictEqual(usage.aiProviderUsage['gemini']?.generations, 5);
    assert.strictEqual(usage.aiProviderUsage['openai']?.generations, 5);
    assert.strictEqual((await repo.getCreditBalance(user.userId))?.balance, 40);
    assert.strictEqual(creditTransactions.length, 10);

    // Identical retry succeeds idempotently without mutating balances/usage/ledger
    const dup = await repo.settleAiUsage({
      userId: user.userId,
      requestId: 'multi-0',
      periodKey: user.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 200,
      outputTokens: 300,
      totalTokens: 500,
      usageSource: 'provider',
      creditsCost: 1,
    });
    assert.strictEqual(dup.ok, true);
    assert.strictEqual(dup.idempotent, true);
    assert.strictEqual(creditTransactions.length, 10);
    assert.strictEqual((await repo.getUsageRecord(user.userId, user.periodKey))?.aiGenerations, 10);

    // Payload mismatch is rejected with SETTLEMENT_PAYLOAD_MISMATCH
    const mismatch = await repo.settleAiUsage({
      userId: user.userId,
      requestId: 'multi-0',
      periodKey: user.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 200,
      outputTokens: 301,
      totalTokens: 501,
      usageSource: 'provider',
      creditsCost: 2,
    });
    assert.strictEqual(mismatch.ok, false);
    assert.strictEqual(mismatch.code, 'SETTLEMENT_PAYLOAD_MISMATCH');

    // Period mismatch is rejected
    const periodMismatch = await repo.settleAiUsage({
      userId: user.userId,
      requestId: 'multi-0',
      periodKey: '2099-01',
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 200,
      outputTokens: 300,
      totalTokens: 500,
      usageSource: 'provider',
      creditsCost: 1,
    });
    assert.strictEqual(periodMismatch.ok, false);
    assert.strictEqual(periodMismatch.code, 'RESERVATION_PERIOD_MISMATCH');
  } finally {
    setBillingRepositoryForTests(null);
  }
});

test('5. Pre-mutation ledger conflict check, shortfall retry consistency, cross-user ownership, and reaper safety', async () => {
  const { repo, creditTransactions, aiCreditReservations } = createFreshTestBillingRepo();
  setBillingRepositoryForTests(repo);
  try {
    const userA = await seedUserWithCredits(repo, crypto.randomUUID(), 2);
    const userB = await seedUserWithCredits(repo, crypto.randomUUID(), 10);

    // Pre-existing conflicting ledger row blocks settlement before any mutation
    const conflictReqId = 'conflict-ledger-1';
    const resC = await repo.reserveAiCredits({
      userId: userA.userId,
      requestId: conflictReqId,
      endpoint: 'ai_chat',
      periodKey: userA.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      reserveAmount: 1,
      ttlSeconds: 600,
    });
    assert.strictEqual(resC.ok, true);
    creditTransactions.push({
      id: crypto.randomUUID(),
      userId: userA.userId,
      delta: -1,
      balanceAfter: 1,
      kind: 'ai_usage',
      referenceId: conflictReqId,
      idempotencyKey: `ai:${conflictReqId}`,
      description: 'Unexpected pre-existing ledger row',
      createdAt: new Date().toISOString(),
    });
    const blockedSettle = await repo.settleAiUsage({
      userId: userA.userId,
      requestId: conflictReqId,
      periodKey: userA.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 100,
      outputTokens: 100,
      totalTokens: 200,
      usageSource: 'provider',
      creditsCost: 1,
    });
    assert.strictEqual(blockedSettle.ok, false);
    assert.strictEqual(blockedSettle.code, 'LEDGER_IDEMPOTENCY_CONFLICT');
    assert.strictEqual(
      aiCreditReservations.find((r) => r.requestId === conflictReqId)?.status,
      'reserved'
    );
    assert.strictEqual(await repo.getUsageRecord(userA.userId, userA.periodKey), null);

    // Cross-user collision / ownership mismatch
    const crossReserve = await repo.reserveAiCredits({
      userId: userB.userId,
      requestId: conflictReqId,
      endpoint: 'ai_chat',
      periodKey: userB.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      reserveAmount: 1,
      ttlSeconds: 600,
    });
    assert.strictEqual(crossReserve.ok, false);
    assert.strictEqual(crossReserve.code, 'RESERVATION_OWNERSHIP_MISMATCH');
    assert.strictEqual((await repo.getCreditBalance(userB.userId))?.balance, 10);

    assert.strictEqual(
      (await repo.extendAiCreditReservation(userB.userId, conflictReqId, 600)).code,
      'RESERVATION_OWNERSHIP_MISMATCH'
    );
    assert.strictEqual(
      (await repo.releaseAiCreditReservation(userB.userId, conflictReqId, 'evil')).code,
      'RESERVATION_OWNERSHIP_MISMATCH'
    );

    // Release returns reserved credit once and never double-refunds
    const rel1 = await repo.releaseAiCreditReservation(userA.userId, conflictReqId, 'cleanup');
    assert.strictEqual(rel1.ok, true);
    assert.strictEqual(rel1.released, true);
    assert.strictEqual(rel1.refundedCredits, 1);
    const rel2 = await repo.releaseAiCreditReservation(userA.userId, conflictReqId, 'cleanup');
    assert.strictEqual(rel2.ok, true);
    assert.strictEqual(rel2.released, false);
    assert.strictEqual(rel2.refundedCredits, 0);
    assert.strictEqual((await repo.getCreditBalance(userA.userId))?.balance, 2);

    // Cannot resurrect released reservation via heartbeat
    const extReleased = await repo.extendAiCreditReservation(userA.userId, conflictReqId, 600);
    assert.strictEqual(extReleased.extended, false);
    assert.strictEqual(extReleased.status, 'released');

    // Expiration -> reaper refund -> late settlement on zero balance tracks unbilledShortfall
    const expReqId = 'late-settle-1';
    await repo.reserveAiCredits({
      userId: userA.userId,
      requestId: expReqId,
      endpoint: 'ai_chat',
      periodKey: userA.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      reserveAmount: 2,
      ttlSeconds: 60,
    });
    const expRow = aiCreditReservations.find((r) => r.requestId === expReqId)!;
    expRow.expiresAt = new Date(Date.now() - 5_000).toISOString();
    assert.strictEqual((await repo.extendAiCreditReservation(userA.userId, expReqId, 600)).extended, false);

    const reapedCount = await repo.reapExpiredAiReservations(50);
    assert.strictEqual(reapedCount, 1);
    assert.strictEqual((await repo.getCreditBalance(userA.userId))?.balance, 2);

    // Second reap refunds nothing
    assert.strictEqual(await repo.reapExpiredAiReservations(50), 0);
    assert.strictEqual((await repo.getCreditBalance(userA.userId))?.balance, 2);

    // Drain balance to 0 externally before late settlement arrives
    await repo.upsertCreditBalance({
      ...(await repo.getCreditBalance(userA.userId))!,
      balance: 0,
    });

    const lateSettle = await repo.settleAiUsage({
      userId: userA.userId,
      requestId: expReqId,
      periodKey: userA.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 1000,
      outputTokens: 1000,
      totalTokens: 2000,
      usageSource: 'provider',
      creditsCost: 4,
    });
    assert.strictEqual(lateSettle.ok, true);
    assert.strictEqual(lateSettle.wasLateSettlement, true);
    assert.strictEqual(lateSettle.creditsDeducted, 0);
    assert.strictEqual(lateSettle.unbilledShortfall, 4);

    // Retry of late settlement with shortfall matches creditsCost === settledCredits + unbilledShortfall
    const lateRetry = await repo.settleAiUsage({
      userId: userA.userId,
      requestId: expReqId,
      periodKey: userA.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 1000,
      outputTokens: 1000,
      totalTokens: 2000,
      usageSource: 'provider',
      creditsCost: 4,
    });
    assert.strictEqual(lateRetry.ok, true);
    assert.strictEqual(lateRetry.idempotent, true);
    assert.strictEqual(lateRetry.unbilledShortfall, 4);
  } finally {
    setBillingRepositoryForTests(null);
  }
});

test('6. adjustUserCreditsAtomic, incrementCloudUsageAtomic, assertAndRecordDeploymentAtomic, and overflow guards', async () => {
  const { repo } = createFreshTestBillingRepo();
  setBillingRepositoryForTests(repo);
  try {
    const user = await seedUserWithCredits(repo, crypto.randomUUID(), 10);
    const other = await seedUserWithCredits(repo, crypto.randomUUID(), 10);

    // Reject 'ai:' namespace in adjustUserCreditsAtomic
    const blockedNs = await repo.adjustUserCreditsAtomic({
      userId: user.userId,
      mode: 'delta',
      amount: 5,
      kind: 'admin_adjustment',
      referenceId: 'x',
      description: 'Blocked namespace',
      idempotencyKey: 'ai:stolen',
    });
    assert.strictEqual(blockedNs.ok, false);
    assert.strictEqual(blockedNs.code, 'RESERVED_IDEMPOTENCY_NAMESPACE');

    // Concurrent idempotent delta adjustment applies exactly once
    const adjResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        repo.adjustUserCreditsAtomic({
          userId: user.userId,
          mode: 'delta',
          amount: 25,
          kind: 'admin_adjustment',
          referenceId: 'ticket-1',
          description: 'Bonus credits',
          idempotencyKey: 'admin:ticket-1',
        })
      )
    );
    assert.strictEqual(adjResults.filter((r) => r.ok && !r.idempotent).length, 1);
    assert.strictEqual((await repo.getCreditBalance(user.userId))?.balance, 35);

    // Cross-user idempotency key mismatch rejected
    const crossAdj = await repo.adjustUserCreditsAtomic({
      userId: other.userId,
      mode: 'delta',
      amount: 25,
      kind: 'admin_adjustment',
      referenceId: 'ticket-1',
      description: 'Cross user',
      idempotencyKey: 'admin:ticket-1',
    });
    assert.strictEqual(crossAdj.ok, false);
    assert.strictEqual(crossAdj.code, 'IDEMPOTENCY_KEY_OWNERSHIP_MISMATCH');

    // Period-scoped plan renewal keys allow recurring grants for the same subscription referenceId
    const subRef = crypto.randomUUID();
    const g1 = await grantPlanCredits(user.userId, 2000, subRef, 'Month 1');
    const g1Dup = await grantPlanCredits(user.userId, 2000, subRef, 'Month 1 retry');
    assert.strictEqual(g1.balance, g1Dup.balance);
    const g2 = await grantPlanCredits(user.userId, 2500, subRef, 'Month 2', 'plan_grant:' + subRef + ':2099-01');
    assert.ok(g2.balance >= 2500);

    // Cloud usage: zero delta is strict no-op, negative/NaN rejected, 0.01 rounds up to 0.10, concurrent adds don't lose increments
    const zeroRes = await repo.incrementCloudUsageAtomic(user.userId, user.periodKey, 0, 0);
    assert.strictEqual(zeroRes.ok, true);
    assert.strictEqual(zeroRes.updated, false);
    assert.strictEqual(await repo.getUsageRecord(user.userId, user.periodKey), null);

    assert.strictEqual(
      (await repo.incrementCloudUsageAtomic(user.userId, user.periodKey, -1, 0)).code,
      'INVALID_CLOUD_USAGE_DELTA'
    );
    assert.strictEqual(
      (await repo.incrementCloudUsageAtomic(user.userId, user.periodKey, Number.NaN, 0)).code,
      'INVALID_CLOUD_USAGE_DELTA'
    );

    const tinyRes = await repo.incrementCloudUsageAtomic(user.userId, user.periodKey, 0.01, 0);
    assert.strictEqual(tinyRes.ok, true);
    assert.strictEqual(tinyRes.cloudExecutionMinutes, 0.1);

    await Promise.all(
      Array.from({ length: 10 }, () =>
        repo.incrementCloudUsageAtomic(user.userId, user.periodKey, 0.5, 0.25)
      )
    );
    const afterCloud = await repo.getUsageRecord(user.userId, user.periodKey);
    assert.strictEqual(afterCloud?.cloudExecutionMinutes, 5.1);
    assert.strictEqual(afterCloud?.workspaceHours, 2.5);

    // Deployment cap enforced atomically under concurrency
    const deployResults = await Promise.all(
      Array.from({ length: 6 }, () =>
        repo.assertAndRecordDeploymentAtomic(user.userId, user.periodKey, 3)
      )
    );
    assert.strictEqual(deployResults.filter((r) => r.ok).length, 3);
    assert.strictEqual(
      deployResults.filter((r) => !r.ok && r.code === 'DEPLOYMENT_LIMIT_EXCEEDED').length,
      3
    );
    assert.strictEqual((await repo.getUsageRecord(user.userId, user.periodKey))?.deploymentsCount, 3);

    // Overflow guard
    const overflowSettle = await repo.settleAiUsage({
      userId: user.userId,
      requestId: 'overflow-test',
      periodKey: user.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputTokens: 2_147_483_648,
      outputTokens: 0,
      totalTokens: 2_147_483_648,
      usageSource: 'provider',
      creditsCost: 20,
    });
    assert.strictEqual(overflowSettle.ok, false);
    assert.strictEqual(overflowSettle.code, 'INVALID_INPUT_TOKENS');

    const overflowAdj = await repo.adjustUserCreditsAtomic({
      userId: user.userId,
      mode: 'delta',
      amount: 2_147_483_647,
      kind: 'admin_adjustment',
      referenceId: 'ovf',
      description: 'Overflow test',
    });
    assert.strictEqual(overflowAdj.ok, false);
    assert.strictEqual(overflowAdj.code, 'INTEGER_OVERFLOW');
  } finally {
    setBillingRepositoryForTests(null);
  }
});

test('7. BILLING_WRITE_QUIESCE=true gates all mutating billing routes with 503 + Retry-After: 30 while leaving /api/health open', async () => {
  const prev = process.env['BILLING_WRITE_QUIESCE'];
  process.env['BILLING_WRITE_QUIESCE'] = 'true';
  try {
    await withHttpServer({}, async (baseUrl) => {
      const health = await fetch(`${baseUrl}/api/health`);
      assert.strictEqual(health.status, 200);

      const gatedPaths = [
        '/api/ai/chat',
        '/api/database/ai/generate',
        '/api/cloud/workspaces/start',
        '/api/cloud/workspaces/proj-1/exec',
        '/api/deployments',
        '/api/billing/subscription/downgrade-free',
        '/api/billing/subscription/cancel',
        '/api/billing/subscription/renew',
        '/api/billing/checkout',
        '/api/billing/verify-payment',
        '/api/billing/webhooks/stripe',
        '/api/billing/webhooks/razorpay',
        '/api/admin/users/user-1/credits',
      ];
      for (const p of gatedPaths) {
        const res = await fetch(`${baseUrl}${p}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
          body: '{}',
        });
        assert.strictEqual(res.status, 503, `Expected 503 for ${p}, got ${res.status}`);
        assert.strictEqual(res.headers.get('retry-after'), '30', `Missing Retry-After on ${p}`);
        const json = (await res.json()) as { code?: string };
        assert.strictEqual(json.code, 'BILLING_MAINTENANCE');
      }
    });
  } finally {
    if (prev !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prev;
    else delete process.env['BILLING_WRITE_QUIESCE'];
  }
});

test('8. HTTP /api/ai/chat enforces Idempotency-Key reconciliation, user isolation, zero-output release, partial settle, and fail-closed RPC errors', async () => {
  const { repo, aiCreditReservations } = createFreshTestBillingRepo();
  setBillingRepositoryForTests(repo);
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';

  try {
    const userA = await seedUserWithCredits(repo, crypto.randomUUID(), 20, { role: 'user' });
    const userB = await seedUserWithCredits(repo, crypto.randomUUID(), 20, { role: 'user' });
    const users = {
      'tok-a': { userId: userA.userId, email: userA.email, role: 'user' as const },
      'tok-b': { userId: userB.userId, email: userB.email, role: 'user' as const },
    };

    let providerCalls = 0;
    const okClient = createFakeStreamingGeminiClient({
      chunks: ['Hello ', 'world!'],
      usage: { total_input_tokens: 600, total_output_tokens: 400, total_tokens: 1000 },
      onCreate: () => {
        providerCalls += 1;
      },
    });

    await withHttpServer({ users, geminiClientOverride: okClient }, async (baseUrl) => {
      // Invalid Idempotency-Key -> 400
      const badKey = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
          'Idempotency-Key': 'bad key with spaces',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(badKey.status, 400);
      assert.strictEqual(((await badKey.json()) as { code?: string }).code, 'INVALID_IDEMPOTENCY_KEY');

      // First call with key 'same-key' completes and settles 2 credits
      const r1 = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
          'Idempotency-Key': 'same-key',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(r1.status, 200);
      await r1.text();
      assert.strictEqual(providerCalls, 1);
      assert.strictEqual((await getUserCreditBalance(userA.userId)).balance, 18);

      // Retry with same key by User A reconciles without calling provider again
      const r1Retry = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
          'Idempotency-Key': 'same-key',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(r1Retry.status, 200);
      const retryJson = (await r1Retry.json()) as {
        idempotent?: boolean;
        status?: string;
        usage?: { creditsUsed?: number; totalTokens?: number };
      };
      assert.strictEqual(retryJson.idempotent, true);
      assert.strictEqual(retryJson.status, 'settled');
      assert.strictEqual(retryJson.usage?.creditsUsed, 2);
      assert.strictEqual(providerCalls, 1);

      // Same raw key used by User B is namespaced independently and executes normally
      const rB = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-b',
          'Idempotency-Key': 'same-key',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(rB.status, 200);
      await rB.text();
      assert.strictEqual(providerCalls, 2);
      assert.strictEqual((await getUserCreditBalance(userB.userId)).balance, 18);
    });

    // Zero-output stream releases reservation and returns REQUEST_PREVIOUSLY_RELEASED on retry
    const emptyClient = createFakeStreamingGeminiClient({ chunks: [] });
    await withHttpServer({ users, geminiClientOverride: emptyClient }, async (baseUrl) => {
      const before = (await getUserCreditBalance(userA.userId)).balance;
      const rEmpty = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
          'Idempotency-Key': 'empty-key',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Nothing' }),
      });
      assert.strictEqual(rEmpty.status, 200);
      await rEmpty.text();
      assert.strictEqual((await getUserCreditBalance(userA.userId)).balance, before);

      const rEmptyRetry = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
          'Idempotency-Key': 'empty-key',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Nothing' }),
      });
      assert.strictEqual(rEmptyRetry.status, 409);
      assert.strictEqual(
        ((await rEmptyRetry.json()) as { code?: string }).code,
        'REQUEST_PREVIOUSLY_RELEASED'
      );
    });

    // In-progress reservation returns 409 REQUEST_IN_PROGRESS + Retry-After: 2
    const inFlightKey = resolveRequestIdempotencyKey(userA.userId, 'inflight-key');
    assert.ok(inFlightKey.ok);
    aiCreditReservations.push({
      id: crypto.randomUUID(),
      userId: userA.userId,
      requestId: inFlightKey.requestId,
      endpoint: 'ai_chat',
      periodKey: userA.periodKey,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      reservedCredits: 1,
      settledCredits: null,
      unbilledShortfall: 0,
      tokensInput: 0,
      tokensOutput: 0,
      totalTokens: 0,
      usageSource: null,
      status: 'reserved',
      wasLateSettlement: false,
      releaseReason: null,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      heartbeatAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      settledAt: null,
      releasedAt: null,
    });
    await withHttpServer({ users, geminiClientOverride: okClient }, async (baseUrl) => {
      const rInFlight = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
          'Idempotency-Key': 'inflight-key',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(rInFlight.status, 409);
      assert.strictEqual(rInFlight.headers.get('retry-after'), '2');
      assert.strictEqual(
        ((await rInFlight.json()) as { code?: string }).code,
        'REQUEST_IN_PROGRESS'
      );
    });

    // Fail-closed: RPC outage on reserveAiCredits returns 500 with zero legacy fallback
    const currentRepo = getBillingRepository();
    setBillingRepositoryForTests({
      ...currentRepo,
      async reserveAiCredits() {
        throw Object.assign(new Error('DB RPC unavailable'), { status: 503 });
      },
    });
    await withHttpServer({ users, geminiClientOverride: okClient }, async (baseUrl) => {
      const failRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-a',
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(failRes.status, 503);
    });
  } finally {
    setBillingRepositoryForTests(null);
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('9. HTTP /api/database/ai/generate charges calling admin personal credits, reconciles retries, releases on failure, and uses usageMetadata', async () => {
  const { repo } = createFreshTestBillingRepo();
  setBillingRepositoryForTests(repo);
  try {
    const admin = await seedUserWithCredits(repo, crypto.randomUUID(), 10, { role: 'admin' });
    const brokeAdmin = await seedUserWithCredits(repo, crypto.randomUUID(), 0, { role: 'admin' });
    const users = {
      'tok-admin': { userId: admin.userId, email: admin.email, role: 'admin' as const },
      'tok-broke': { userId: brokeAdmin.userId, email: brokeAdmin.email, role: 'admin' as const },
    };

    let genCalls = 0;
    const modelsOverride = createFakeModelsOverride({
      usageMetadata: { promptTokenCount: 700, candidatesTokenCount: 800, totalTokenCount: 1500 },
      onGenerate: () => {
        genCalls += 1;
      },
    });

    await withHttpServer({ users, geminiModelsOverride: modelsOverride }, async (baseUrl) => {
      // Broke admin receives 402 INSUFFICIENT_CREDITS without invoking Gemini
      const brokeRes = await fetch(`${baseUrl}/api/database/ai/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-broke',
        },
        body: JSON.stringify({ prompt: 'Create a notes table' }),
      });
      assert.strictEqual(brokeRes.status, 402);
      assert.strictEqual(
        ((await brokeRes.json()) as { code?: string }).code,
        'INSUFFICIENT_CREDITS'
      );
      assert.strictEqual(genCalls, 0);

      // Admin succeeds, usageMetadata drives 1500 tokens -> 3 credits
      const okRes = await fetch(`${baseUrl}/api/database/ai/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-admin',
          'Idempotency-Key': 'db-gen-1',
        },
        body: JSON.stringify({ prompt: 'Create a notes table' }),
      });
      assert.strictEqual(okRes.status, 200);
      const okJson = (await okRes.json()) as {
        ok?: boolean;
        usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number; creditsUsed?: number; source?: string };
      };
      assert.strictEqual(okJson.ok, true);
      assert.strictEqual(okJson.usage?.source, 'provider');
      assert.strictEqual(okJson.usage?.totalTokens, 1500);
      assert.strictEqual(okJson.usage?.creditsUsed, 3);
      assert.strictEqual((await getUserCreditBalance(admin.userId)).balance, 7);
      assert.strictEqual(genCalls, 1);

      // Retry reconciles idempotently without re-invoking Gemini
      const retryRes = await fetch(`${baseUrl}/api/database/ai/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-admin',
          'Idempotency-Key': 'db-gen-1',
        },
        body: JSON.stringify({ prompt: 'Create a notes table' }),
      });
      assert.strictEqual(retryRes.status, 200);
      const retryJson = (await retryRes.json()) as { idempotent?: boolean; usage?: { creditsUsed?: number } };
      assert.strictEqual(retryJson.idempotent, true);
      assert.strictEqual(retryJson.usage?.creditsUsed, 3);
      assert.strictEqual(genCalls, 1);
    });

    // Provider error releases reservation
    const failingModels = createFakeModelsOverride({
      throwError: Object.assign(new Error('Model overloaded'), { status: 503 }),
    });
    await withHttpServer({ users, geminiModelsOverride: failingModels }, async (baseUrl) => {
      const before = (await getUserCreditBalance(admin.userId)).balance;
      const errRes = await fetch(`${baseUrl}/api/database/ai/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer tok-admin',
          'Idempotency-Key': 'db-gen-fail',
        },
        body: JSON.stringify({ prompt: 'Fail please' }),
      });
      assert.strictEqual(errRes.status, 503);
      assert.strictEqual((await getUserCreditBalance(admin.userId)).balance, before);
    });
  } finally {
    setBillingRepositoryForTests(null);
  }
});
