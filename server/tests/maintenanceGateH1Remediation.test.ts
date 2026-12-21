import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createApp } from '../../server.ts';
import type { GeminiInteractionsClient } from '../aiProviders.ts';
import type { RoleResolver, TokenVerifier } from '../middleware/authMiddleware.ts';
import {
  BILLING_MAINTENANCE_CODE,
  BILLING_MAINTENANCE_MESSAGE,
  BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
  BILLING_WRITE_QUIESCE_RULES,
  beginBillingOperation,
  createBillingMaintenanceError,
  createBillingWriteQuiesceMiddleware,
  getBillingWriteQuiesceManifest,
  isBillingMaintenanceError,
  isBillingWriteQuiesceRoute,
  trackBillingOperation,
} from '../middleware/billingWriteQuiesce.ts';
import {
  getCurrentPeriodKey,
  getDefaultPlans,
  setBillingRepositoryForTests,
  syncBillingToPostgresIfConfigured,
  type AdminRoleRecord,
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
import {
  handleRazorpayWebhook,
  handleStripeWebhook,
  issueRefundForPayment,
} from '../services/paymentService.ts';
import {
  cancelUserSubscription,
  renewUserSubscription,
} from '../services/subscriptionService.ts';
import { extendAiCreditReservationForRequest } from '../services/usageService.ts';

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function createDeferred() {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = async () => {
      try {
        if (await predicate()) {
          resolve();
          return;
        }
      } catch (err) {
        reject(err);
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Timed out waiting for condition'));
        return;
      }
      setTimeout(() => {
        void tick();
      }, 15);
    };
    void tick();
  });
}

function createTestRepo(hooks?: {
  onUpdatePayment?: (id: string) => void | Promise<void>;
  onUpdateSubscription?: (id: string) => void | Promise<void>;
  onReserveAiCredits?: () => Promise<void>;
  onSettleAiUsage?: () => Promise<void>;
  onReleaseAiReservation?: () => Promise<void>;
  onExtendAiReservation?: () => Promise<void>;
  onIncrementCloudUsage?: () => Promise<void>;
  onGetUsageRecord?: () => Promise<void>;
}) {
  const writes: string[] = [];
  const plans = new Map<string, SubscriptionPlanRecord>(
    getDefaultPlans().map((p) => [p.id, { ...p }])
  );
  const roles = new Map<string, AdminRoleRecord>();
  const subs = new Map<string, UserSubscriptionRecord>();
  const payments = new Map<string, PaymentRecord>();
  const invoices = new Map<string, InvoiceRecord>();
  const usage = new Map<string, UsageRecord>();
  const balances = new Map<string, CreditBalanceRecord>();
  const txs: CreditTransactionRecord[] = [];
  const events = new Map<string, BillingEventRecord>();
  const reservations = new Map<
    string,
    {
      userId: string;
      requestId: string;
      periodKey: string;
      modelId: string;
      providerId: string;
      reservedCredits: number;
      status: 'reserved' | 'settled' | 'released' | 'expired';
    }
  >();

  const repo: BillingRepository = {
    isPersistentDb: false,
    async listPlans() {
      return Array.from(plans.values());
    },
    async getPlanById(planId) {
      return plans.get(planId) ?? null;
    },
    async updatePlan(planId, updated) {
      writes.push(`updatePlan:${planId}`);
      plans.set(planId, { ...updated });
      return { ...updated };
    },
    async listAdminRoles() {
      return Array.from(roles.values());
    },
    async getAdminRole(userId) {
      return roles.get(userId) ?? null;
    },
    async upsertAdminRole(record) {
      writes.push(`upsertAdminRole:${record.userId}`);
      roles.set(record.userId, { ...record });
      return { ...record };
    },
    async getActiveSubscription(userId) {
      for (const s of subs.values()) {
        if (s.userId === userId && s.status === 'active') return { ...s };
      }
      return null;
    },
    async getSubscriptionById(id) {
      const s = subs.get(id);
      return s ? { ...s } : null;
    },
    async listSubscriptions(userId) {
      return Array.from(subs.values()).filter((s) => !userId || s.userId === userId);
    },
    async insertSubscription(sub) {
      writes.push(`insertSubscription:${sub.planId}`);
      subs.set(sub.id, { ...sub });
      return { ...sub };
    },
    async cancelActiveSubscriptions(userId, canceledAt) {
      writes.push(`cancelActiveSubscriptions:${userId}`);
      for (const [id, s] of subs.entries()) {
        if (s.userId === userId && s.status === 'active') {
          subs.set(id, { ...s, status: 'canceled', canceledAt, updatedAt: canceledAt });
        }
      }
    },
    async updateSubscription(id, patch) {
      writes.push(`updateSubscription:${id}`);
      const existing = subs.get(id);
      if (!existing) throw new Error('Sub not found');
      const next = { ...existing, ...patch };
      subs.set(id, next);
      await hooks?.onUpdateSubscription?.(id);
      return { ...next };
    },
    async insertPayment(payment) {
      writes.push(`insertPayment:${payment.id}`);
      payments.set(payment.id, { ...payment });
      return { ...payment };
    },
    async updatePayment(id, patch) {
      writes.push(`updatePayment:${id}`);
      const existing = payments.get(id);
      if (!existing) throw new Error('Payment not found');
      const next = { ...existing, ...patch };
      payments.set(id, next);
      await hooks?.onUpdatePayment?.(id);
      return { ...next };
    },
    async getPaymentById(id) {
      const p = payments.get(id);
      return p ? { ...p } : null;
    },
    async findPaymentByOrderOrSession(provider, ref) {
      return (
        Array.from(payments.values()).find(
          (p) => p.provider === provider && p.providerOrderOrSessionId === ref
        ) ?? null
      );
    },
    async findPaymentByProviderPaymentId(provider, ref) {
      return (
        Array.from(payments.values()).find(
          (p) => p.provider === provider && p.providerPaymentId === ref
        ) ?? null
      );
    },
    async listPayments(userId, limit = 100) {
      return Array.from(payments.values())
        .filter((p) => !userId || p.userId === userId)
        .slice(0, limit);
    },
    async countInvoices() {
      return invoices.size;
    },
    async getInvoiceById(id) {
      const inv = invoices.get(id);
      return inv ? { ...inv } : null;
    },
    async getInvoiceByPaymentId(paymentId) {
      return Array.from(invoices.values()).find((i) => i.paymentId === paymentId) ?? null;
    },
    async listInvoices(userId, limit = 100) {
      return Array.from(invoices.values())
        .filter((i) => !userId || i.userId === userId)
        .slice(0, limit);
    },
    async insertInvoice(invoice) {
      writes.push(`insertInvoice:${invoice.id}`);
      invoices.set(invoice.id, { ...invoice });
      return { ...invoice };
    },
    async markInvoicesRefundedByPaymentId(paymentId) {
      writes.push(`markInvoicesRefundedByPaymentId:${paymentId}`);
      for (const [id, i] of invoices.entries()) {
        if (i.paymentId === paymentId) invoices.set(id, { ...i, status: 'refunded' });
      }
    },
    async getUsageRecord(userId, periodKey) {
      await hooks?.onGetUsageRecord?.();
      return usage.get(`${userId}:${periodKey}`) ?? null;
    },
    async listUsageRecords(userId, periodKey) {
      return Array.from(usage.values()).filter(
        (u) => (!userId || u.userId === userId) && (!periodKey || u.periodKey === periodKey)
      );
    },
    async insertOrGetUsageRecord(record) {
      writes.push(`insertOrGetUsageRecord:${record.userId}`);
      const key = `${record.userId}:${record.periodKey}`;
      const existing = usage.get(key);
      if (existing) return { ...existing };
      usage.set(key, { ...record });
      return { ...record };
    },
    async updateUsageRecord(id, patch) {
      writes.push(`updateUsageRecord:${id}`);
      for (const [key, u] of usage.entries()) {
        if (u.id === id) {
          const next = { ...u, ...patch };
          usage.set(key, next);
          return { ...next };
        }
      }
      throw new Error('Usage not found');
    },
    async getCreditBalance(userId) {
      const b = balances.get(userId);
      return b ? { ...b } : null;
    },
    async insertCreditBalanceIfMissing(record) {
      writes.push(`insertCreditBalanceIfMissing:${record.userId}`);
      const existing = balances.get(record.userId);
      if (existing) return { created: false, record: { ...existing } };
      balances.set(record.userId, { ...record });
      return { created: true, record: { ...record } };
    },
    async rolloverCreditBalanceIfPeriodMatches(userId, prevPeriodKey, nextRecord) {
      writes.push(`rolloverCreditBalanceIfPeriodMatches:${userId}`);
      const existing = balances.get(userId);
      if (!existing || existing.periodKey !== prevPeriodKey) {
        return { updated: false, record: existing ? { ...existing } : { ...nextRecord } };
      }
      balances.set(userId, { ...nextRecord });
      return { updated: true, record: { ...nextRecord } };
    },
    async upsertCreditBalance(record) {
      writes.push(`upsertCreditBalance:${record.userId}`);
      balances.set(record.userId, { ...record });
      return { ...record };
    },
    async conditionalDeductCredits(userId, amount, updatedAt) {
      writes.push(`conditionalDeductCredits:${userId}`);
      const existing = balances.get(userId);
      if (!existing || existing.balance < amount) {
        return { deducted: false, record: existing ? { ...existing } : null };
      }
      const next = { ...existing, balance: existing.balance - amount, updatedAt };
      balances.set(userId, next);
      return { deducted: true, record: { ...next } };
    },
    async listCreditTransactions(userId, limit = 50) {
      return txs.filter((t) => t.userId === userId).slice(0, limit);
    },
    async insertCreditTransaction(tx) {
      writes.push(`insertCreditTransaction:${tx.kind}`);
      txs.push({ ...tx });
      return { ...tx };
    },
    async getBillingEventByEventId(eventId) {
      return events.get(eventId) ?? null;
    },
    async insertBillingEventIdempotent(event) {
      writes.push(`insertBillingEventIdempotent:${event.eventId}`);
      if (events.has(event.eventId)) {
        return { inserted: false, event: { ...events.get(event.eventId)! } };
      }
      events.set(event.eventId, { ...event });
      return { inserted: true, event: { ...event } };
    },
    async reserveAiCredits(input) {
      await hooks?.onReserveAiCredits?.();
      writes.push(`reserveAiCredits:${input.requestId}`);
      const bal = balances.get(input.userId);
      if (!bal || bal.balance < input.reserveAmount) {
        return { ok: false, code: 'INSUFFICIENT_CREDITS', balance: bal?.balance ?? 0 };
      }
      const next = { ...bal, balance: bal.balance - input.reserveAmount };
      balances.set(input.userId, next);
      reservations.set(input.requestId, {
        userId: input.userId,
        requestId: input.requestId,
        periodKey: input.periodKey,
        modelId: input.modelId,
        providerId: input.providerId,
        reservedCredits: input.reserveAmount,
        status: 'reserved',
      });
      return {
        ok: true,
        idempotent: false,
        requestId: input.requestId,
        status: 'reserved',
        periodKey: input.periodKey,
        reservedCredits: input.reserveAmount,
        balance: next.balance,
        balanceBeforeReserve: bal.balance,
      };
    },
    async extendAiCreditReservation(_userId, requestId) {
      await hooks?.onExtendAiReservation?.();
      const r = reservations.get(requestId);
      if (!r) return { ok: false, extended: false, code: 'RESERVATION_NOT_FOUND' };
      return { ok: true, extended: true, status: r.status };
    },
    async settleAiUsage(input) {
      await hooks?.onSettleAiUsage?.();
      writes.push(`settleAiUsage:${input.requestId}`);
      const r = reservations.get(input.requestId);
      if (!r) return { ok: false, code: 'RESERVATION_NOT_FOUND' };
      r.status = 'settled';
      const bal = balances.get(input.userId);
      return {
        ok: true,
        idempotent: false,
        requestId: input.requestId,
        creditsDeducted: input.creditsCost,
        unbilledShortfall: 0,
        wasLateSettlement: false,
        balance: bal?.balance ?? 0,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        totalTokens: input.totalTokens,
        usageSource: input.usageSource,
      };
    },
    async releaseAiCreditReservation(userId, requestId) {
      await hooks?.onReleaseAiReservation?.();
      writes.push(`releaseAiCreditReservation:${requestId}`);
      const r = reservations.get(requestId);
      if (!r) return { ok: false, released: false, code: 'RESERVATION_NOT_FOUND' };
      if (r.status === 'reserved') {
        r.status = 'released';
        const bal = balances.get(userId);
        if (bal) balances.set(userId, { ...bal, balance: bal.balance + r.reservedCredits });
      }
      return { ok: true, released: true, status: 'released', refundedCredits: r.reservedCredits };
    },
    async reapExpiredAiReservations() {
      return 0;
    },
    async adjustUserCreditsAtomic(input) {
      writes.push(`adjustUserCreditsAtomic:${input.kind}`);
      const existing = balances.get(input.userId);
      const nextBal =
        input.mode === 'floor_grant'
          ? Math.max(existing?.balance ?? 0, input.amount)
          : Math.max(0, (existing?.balance ?? 0) + input.amount);
      const now = new Date().toISOString();
      const updated: CreditBalanceRecord = {
        userId: input.userId,
        balance: nextBal,
        monthlyAllowance: input.monthlyAllowance ?? existing?.monthlyAllowance ?? nextBal,
        periodKey: input.periodKey ?? existing?.periodKey ?? getCurrentPeriodKey(),
        updatedAt: now,
      };
      balances.set(input.userId, updated);
      txs.push({
        id: crypto.randomUUID(),
        userId: input.userId,
        delta: input.amount,
        balanceAfter: nextBal,
        kind: input.kind,
        referenceId: input.referenceId,
        description: input.description,
        createdAt: now,
      });
      return {
        ok: true,
        idempotent: false,
        balance: updated.balance,
        monthlyAllowance: updated.monthlyAllowance,
        periodKey: updated.periodKey,
        updatedAt: updated.updatedAt,
      };
    },
    async incrementCloudUsageAtomic(userId, periodKey, minutesDelta) {
      await hooks?.onIncrementCloudUsage?.();
      writes.push(`incrementCloudUsageAtomic:${userId}`);
      const key = `${userId}:${periodKey}`;
      const existing = usage.get(key);
      const nextMinutes = Number(((existing?.cloudExecutionMinutes ?? 0) + minutesDelta).toFixed(2));
      usage.set(key, {
        id: existing?.id ?? crypto.randomUUID(),
        userId,
        periodKey,
        aiTokens: existing?.aiTokens ?? 0,
        aiGenerations: existing?.aiGenerations ?? 0,
        aiProviderUsage: existing?.aiProviderUsage ?? {},
        cloudExecutionMinutes: nextMinutes,
        workspaceHours: existing?.workspaceHours ?? 0,
        storageMb: existing?.storageMb ?? 0,
        deploymentsCount: existing?.deploymentsCount ?? 0,
        projectCount: existing?.projectCount ?? 0,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true, cloudExecutionMinutes: nextMinutes };
    },
    async assertAndRecordDeploymentAtomic(userId, periodKey, maxDeployments) {
      writes.push(`assertAndRecordDeploymentAtomic:${userId}`);
      const key = `${userId}:${periodKey}`;
      const existing = usage.get(key);
      const count = existing?.deploymentsCount ?? 0;
      if (count >= maxDeployments) {
        return { ok: false, code: 'DEPLOYMENT_LIMIT_EXCEEDED', deploymentsCount: count };
      }
      const nextCount = count + 1;
      usage.set(key, {
        id: existing?.id ?? crypto.randomUUID(),
        userId,
        periodKey,
        aiTokens: existing?.aiTokens ?? 0,
        aiGenerations: existing?.aiGenerations ?? 0,
        aiProviderUsage: existing?.aiProviderUsage ?? {},
        cloudExecutionMinutes: existing?.cloudExecutionMinutes ?? 0,
        workspaceHours: existing?.workspaceHours ?? 0,
        storageMb: existing?.storageMb ?? 0,
        deploymentsCount: nextCount,
        projectCount: existing?.projectCount ?? 0,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true, deploymentsCount: nextCount };
    },
  };

  return { repo, writes, roles, subs, payments, invoices, usage, balances, txs, events, reservations };
}

function makeAuthOptions(role: 'user' | 'admin' = 'admin') {
  const userId = `u-${crypto.randomUUID()}`;
  const email = `${role}-${userId.slice(0, 6)}@example.com`;
  const verifyToken: TokenVerifier = async () => ({
    userId,
    email,
    emailConfirmed: true,
    displayName: 'Test User',
  });
  const resolveUserRole: RoleResolver = async () => role;
  return { userId, email, verifyToken, resolveUserRole };
}

test('H-1B.1: Client disconnect during AI streaming does not prematurely drop inFlightBillingWrites until settlement completes', async () => {
  const prevQuiesce = process.env['BILLING_WRITE_QUIESCE'];
  const prevGeminiKey = process.env['GEMINI_API_KEY'];
  delete process.env['BILLING_WRITE_QUIESCE'];
  process.env['GEMINI_API_KEY'] = 'test-key-h1b';

  const settleStarted = createDeferred();
  const settleRelease = createDeferred();
  const firstChunkSent = createDeferred();
  const spy = createTestRepo({
    onSettleAiUsage: async () => {
      settleStarted.resolve();
      await settleRelease.promise;
    },
  });

  const auth = makeAuthOptions('admin');
  spy.balances.set(auth.userId, {
    userId: auth.userId,
    balance: 100,
    monthlyAllowance: 100,
    periodKey: getCurrentPeriodKey(),
    updatedAt: new Date().toISOString(),
  });
  spy.subs.set(`sub-${auth.userId}`, {
    id: `sub-${auth.userId}`,
    userId: auth.userId,
    userEmail: auth.email,
    planId: 'pro',
    billingCycle: 'monthly',
    status: 'active',
    provider: 'internal',
    providerSubscriptionId: null,
    currentPeriodStart: new Date().toISOString(),
    currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const geminiClientOverride = {
    interactions: {
      async create() {
        async function* generate() {
          yield {
            event_type: 'step.delta',
            index: 0,
            delta: { type: 'text', text: 'partial generated output' },
          };
          firstChunkSent.resolve();
          await new Promise((r) => setTimeout(r, 80));
        }
        return generate();
      },
    },
  } as unknown as GeminiInteractionsClient;

  setBillingRepositoryForTests(spy.repo);
  try {
    const app = createApp({
      verifyToken: auth.verifyToken,
      resolveUserRole: auth.resolveUserRole,
      geminiClientOverride,
    });

    await withServer(app, async (baseUrl) => {
      const clientAbort = new AbortController();
      const streamPromise = fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-token',
          Origin: 'http://localhost:3000',
          'Idempotency-Key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          modelId: 'gemini-4-hydrogen',
          prompt: 'Hello streaming drain test',
          mode: 'ask',
        }),
        signal: clientAbort.signal,
      })
        .then(async (res) => {
          if (res.status !== 200) {
            firstChunkSent.reject(new Error(`Unexpected HTTP status ${res.status}`));
            return;
          }
          const reader = res.body?.getReader();
          if (reader) {
            await reader.read();
            clientAbort.abort();
          }
        })
        .catch((err) => {
          if ((err as Error)?.name !== 'AbortError') {
            firstChunkSent.reject(err);
          }
        });

      await firstChunkSent.promise;
      await streamPromise;
      await settleStarted.promise;

      // Client has disconnected and HTTP close fired, BUT settlement is still running!
      const midHealthRes = await fetch(`${baseUrl}/api/health`);
      const midHealth = (await midHealthRes.json()) as {
        inFlightBillingWrites: number;
        inFlightHttpBillingRequests: number;
        inFlightBillingOperations: number;
      };
      assert.strictEqual(
        midHealth.inFlightBillingWrites,
        1,
        `Drain counter must remain 1 while settlement runs after disconnect, got ${JSON.stringify(midHealth)}`
      );
      assert.ok(
        midHealth.inFlightBillingOperations >= 1,
        `Expected active server operation >= 1, got ${JSON.stringify(midHealth)}`
      );

      // Now finish settlement -> drain counter drops strictly once to 0
      settleRelease.resolve();
      await waitFor(async () => {
        const res = await fetch(`${baseUrl}/api/health`);
        const json = (await res.json()) as { inFlightBillingWrites: number };
        return json.inFlightBillingWrites === 0;
      });

      const endHealthRes = await fetch(`${baseUrl}/api/health`);
      const endHealth = (await endHealthRes.json()) as {
        inFlightBillingWrites: number;
        inFlightHttpBillingRequests: number;
        inFlightBillingOperations: number;
      };
      assert.strictEqual(endHealth.inFlightBillingWrites, 0);
      assert.strictEqual(endHealth.inFlightHttpBillingRequests, 0);
      assert.strictEqual(endHealth.inFlightBillingOperations, 0);
    });
  } finally {
    setBillingRepositoryForTests(null);
    if (prevQuiesce !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prevQuiesce;
    else delete process.env['BILLING_WRITE_QUIESCE'];
    if (prevGeminiKey !== undefined) process.env['GEMINI_API_KEY'] = prevGeminiKey;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('H-1B.2: Operation holds never double-decrement, and heartbeat/error/abort paths clean up to zero', async () => {
  const gate = createBillingWriteQuiesceMiddleware({ isEnabled: () => false });
  const app = express();
  app.use(gate.middleware);
  app.get('/api/health', (_req, res) => {
    res.json(gate.getState());
  });

  const opRelease = createDeferred();
  app.post('/api/billing/checkout', async (_req, res) => {
    const done = beginBillingOperation('manual_op');
    // Intentionally invoke error inside tracked operation after sending response
    res.json({ ok: true });
    await opRelease.promise;
    // Duplicate release calls must NOT double-decrement
    done();
    done();
  });

  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/billing/checkout`, { method: 'POST' });
    assert.strictEqual(res.status, 200);
    await res.text();

    // HTTP finished, background op still active -> inFlightCount must remain 1
    const mid = gate.getState();
    assert.strictEqual(mid.httpInFlightCount, 0);
    assert.strictEqual(mid.activeOperationCount, 1);
    assert.strictEqual(mid.inFlightCount, 1);

    opRelease.resolve();
    await waitFor(() => gate.getState().inFlightCount === 0);
    const doneState = gate.getState();
    assert.strictEqual(doneState.inFlightCount, 0);
    assert.strictEqual(doneState.httpInFlightCount, 0);
    assert.strictEqual(doneState.activeOperationCount, 0);
  });

  // Error inside trackBillingOperation releases cleanly
  const errGate = createBillingWriteQuiesceMiddleware({ isEnabled: () => false });
  const errApp = express();
  errApp.use(errGate.middleware);
  errApp.post('/api/deployments', async (_req, res) => {
    try {
      await trackBillingOperation('failing_op', async () => {
        throw new Error('simulated boom');
      });
    } catch {
      res.status(500).json({ ok: false });
    }
  });
  await withServer(errApp, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/deployments`, { method: 'POST' });
    assert.strictEqual(res.status, 500);
    await waitFor(() => errGate.getState().inFlightCount === 0);
    assert.strictEqual(errGate.getState().activeOperationCount, 0);
  });

  // Heartbeat tracking holds standalone operation count until resolved
  const hbDeferred = createDeferred();
  const spy = createTestRepo({
    onExtendAiReservation: async () => {
      await hbDeferred.promise;
    },
  });
  setBillingRepositoryForTests(spy.repo);
  try {
    const hbPromise = extendAiCreditReservationForRequest({
      userId: 'u-hb',
      requestId: 'req-hb',
      ttlSeconds: 300,
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual(gate.getState().activeOperationCount, 1);
    assert.strictEqual(gate.getState().inFlightCount, 1);
    hbDeferred.resolve();
    await hbPromise;
    assert.strictEqual(gate.getState().activeOperationCount, 0);
    assert.strictEqual(gate.getState().inFlightCount, 0);
  } finally {
    setBillingRepositoryForTests(null);
  }
});

test('H-1A: Mid-flight maintenance transitions never leave partial refunds, half-canceled subscriptions, or ungranted renewals', async () => {
  const prevQuiesce = process.env['BILLING_WRITE_QUIESCE'];
  const prevStripe = process.env['STRIPE_WEBHOOK_SECRET'];
  const prevRzp = process.env['RAZORPAY_WEBHOOK_SECRET'];
  process.env['STRIPE_WEBHOOK_SECRET'] = 'whsec_h1a_test';
  process.env['RAZORPAY_WEBHOOK_SECRET'] = 'rzp_h1a_test';

  try {
    // 1) Stripe charge.refunded: flip BILLING_WRITE_QUIESCE=true right after updatePayment
    delete process.env['BILLING_WRITE_QUIESCE'];
    const stripeSpy = createTestRepo({
      onUpdatePayment: () => {
        process.env['BILLING_WRITE_QUIESCE'] = 'true';
      },
    });
    const uid = `u-stripe-${crypto.randomUUID()}`;
    const payId = `pay-${crypto.randomUUID()}`;
    const subId = `sub-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    stripeSpy.payments.set(payId, {
      id: payId,
      userId: uid,
      userEmail: 'u@example.com',
      planId: 'pro',
      billingCycle: 'monthly',
      provider: 'stripe',
      providerOrderOrSessionId: 'cs_h1a',
      providerPaymentId: 'pi_h1a',
      amountCents: 2900,
      currency: 'USD',
      status: 'succeeded',
      failureReason: null,
      subscriptionId: subId,
      verifiedAt: now,
      refundedAmountCents: 0,
      refundedAt: null,
      createdAt: now,
    });
    stripeSpy.invoices.set(`inv-${payId}`, {
      id: `inv-${payId}`,
      invoiceNumber: 'INV-H1A-0001',
      userId: uid,
      userEmail: 'u@example.com',
      paymentId: payId,
      planId: 'pro',
      planName: 'Pro',
      billingCycle: 'monthly',
      amountCents: 2900,
      currency: 'USD',
      status: 'paid',
      periodStart: now,
      periodEnd: now,
      issuedAt: now,
    });
    stripeSpy.subs.set(subId, {
      id: subId,
      userId: uid,
      userEmail: 'u@example.com',
      planId: 'pro',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'stripe',
      providerSubscriptionId: 'pi_h1a',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: now,
      updatedAt: now,
    });
    setBillingRepositoryForTests(stripeSpy.repo);

    const payload = Buffer.from(
      JSON.stringify({
        id: `evt_h1a_${crypto.randomUUID()}`,
        type: 'charge.refunded',
        data: { object: { id: 'cs_h1a', payment_intent: 'pi_h1a' } },
      }),
      'utf8'
    );
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac('sha256', process.env['STRIPE_WEBHOOK_SECRET']!)
      .update(`${ts}.${payload.toString('utf8')}`)
      .digest('hex');

    const result = await handleStripeWebhook(payload, `t=${ts},v1=${sig}`);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(stripeSpy.payments.get(payId)?.status, 'refunded');
    assert.strictEqual(stripeSpy.invoices.get(`inv-${payId}`)?.status, 'refunded');
    const activeAfterStripe = Array.from(stripeSpy.subs.values()).find((s) => s.status === 'active');
    assert.strictEqual(activeAfterStripe?.planId, 'free');
    assert.strictEqual(stripeSpy.events.size, 1);

    // Subsequent NEW refund/webhook while quiesced MUST fail closed with zero extra writes
    const writesBefore = stripeSpy.writes.length;
    await assert.rejects(
      () => issueRefundForPayment(payId, 'dup'),
      (err: unknown) => isBillingMaintenanceError(err) && err.status === 503
    );
    await assert.rejects(
      () => handleStripeWebhook(payload, `t=${ts},v1=${sig}`),
      (err: unknown) => isBillingMaintenanceError(err) && err.status === 503
    );
    assert.strictEqual(stripeSpy.writes.length, writesBefore);

    // 2) Razorpay refund.processed: flip BILLING_WRITE_QUIESCE=true right after updatePayment
    delete process.env['BILLING_WRITE_QUIESCE'];
    const rzpSpy = createTestRepo({
      onUpdatePayment: () => {
        process.env['BILLING_WRITE_QUIESCE'] = 'true';
      },
    });
    const rzpPayId = `pay-rzp-${crypto.randomUUID()}`;
    rzpSpy.payments.set(rzpPayId, {
      id: rzpPayId,
      userId: uid,
      userEmail: 'u@example.com',
      planId: 'pro',
      billingCycle: 'monthly',
      provider: 'razorpay',
      providerOrderOrSessionId: 'order_h1a',
      providerPaymentId: 'pay_rzp_1',
      amountCents: 2900,
      currency: 'USD',
      status: 'succeeded',
      failureReason: null,
      subscriptionId: subId,
      verifiedAt: now,
      refundedAmountCents: 0,
      refundedAt: null,
      createdAt: now,
    });
    rzpSpy.invoices.set(`inv-${rzpPayId}`, {
      id: `inv-${rzpPayId}`,
      invoiceNumber: 'INV-H1A-0002',
      userId: uid,
      userEmail: 'u@example.com',
      paymentId: rzpPayId,
      planId: 'pro',
      planName: 'Pro',
      billingCycle: 'monthly',
      amountCents: 2900,
      currency: 'USD',
      status: 'paid',
      periodStart: now,
      periodEnd: now,
      issuedAt: now,
    });
    setBillingRepositoryForTests(rzpSpy.repo);

    const rzpBody = Buffer.from(
      JSON.stringify({
        event: 'refund.processed',
        payload: { payment: { entity: { id: 'pay_rzp_1', order_id: 'order_h1a' } } },
      }),
      'utf8'
    );
    const rzpSig = crypto
      .createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
      .update(rzpBody)
      .digest('hex');

    await handleRazorpayWebhook(rzpBody, rzpSig);
    assert.strictEqual(rzpSpy.payments.get(rzpPayId)?.status, 'refunded');
    assert.strictEqual(rzpSpy.invoices.get(`inv-${rzpPayId}`)?.status, 'refunded');
    assert.strictEqual(
      Array.from(rzpSpy.subs.values()).find((s) => s.status === 'active')?.planId,
      'free'
    );

    // 3) cancelUserSubscription({ immediate: true }): flip inside updateSubscription
    delete process.env['BILLING_WRITE_QUIESCE'];
    const cancelSpy = createTestRepo({
      onUpdateSubscription: () => {
        process.env['BILLING_WRITE_QUIESCE'] = 'true';
      },
    });
    const proSubId = `pro-${crypto.randomUUID()}`;
    cancelSpy.subs.set(proSubId, {
      id: proSubId,
      userId: uid,
      userEmail: 'u@example.com',
      planId: 'pro',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'stripe',
      providerSubscriptionId: 'sub_pro',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: now,
      updatedAt: now,
    });
    setBillingRepositoryForTests(cancelSpy.repo);
    const downgraded = await cancelUserSubscription({
      userId: uid,
      userEmail: 'u@example.com',
      immediate: true,
    });
    assert.strictEqual(downgraded.planId, 'free');
    assert.strictEqual(downgraded.status, 'active');
    assert.strictEqual(cancelSpy.subs.get(proSubId)?.status, 'canceled');

    // New cancel while quiesced fails closed
    await assert.rejects(
      () => cancelUserSubscription({ userId: uid, userEmail: 'u@example.com', immediate: true }),
      (err: unknown) => isBillingMaintenanceError(err) && err.status === 503
    );

    // 4) renewUserSubscription: flip inside updateSubscription -> grantPlanCredits still runs
    delete process.env['BILLING_WRITE_QUIESCE'];
    const renewSpy = createTestRepo({
      onUpdateSubscription: () => {
        process.env['BILLING_WRITE_QUIESCE'] = 'true';
      },
    });
    const freeSubId = `free-${crypto.randomUUID()}`;
    renewSpy.subs.set(freeSubId, {
      id: freeSubId,
      userId: uid,
      userEmail: 'u@example.com',
      planId: 'free',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'internal',
      providerSubscriptionId: null,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: now,
      updatedAt: now,
    });
    setBillingRepositoryForTests(renewSpy.repo);
    await renewUserSubscription(uid, 'u@example.com');
    assert.ok(
      renewSpy.writes.some((w) => w === 'adjustUserCreditsAtomic:plan_grant'),
      `Expected grantPlanCredits to complete for admitted renewal, writes=${renewSpy.writes.join(',')}`
    );

    // New renewal while quiesced fails closed
    await assert.rejects(
      () => renewUserSubscription(uid, 'u@example.com'),
      (err: unknown) => isBillingMaintenanceError(err) && err.status === 503
    );
  } finally {
    setBillingRepositoryForTests(null);
    if (prevQuiesce !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prevQuiesce;
    else delete process.env['BILLING_WRITE_QUIESCE'];
    if (prevStripe !== undefined) process.env['STRIPE_WEBHOOK_SECRET'] = prevStripe;
    else delete process.env['STRIPE_WEBHOOK_SECRET'];
    if (prevRzp !== undefined) process.env['RAZORPAY_WEBHOOK_SECRET'] = prevRzp;
    else delete process.env['RAZORPAY_WEBHOOK_SECRET'];
  }
});

test('M-1: Catch blocks on /api/ai/chat, /api/database/ai/generate, and streaming SSE emit standardized maintenance responses', async () => {
  const prevQuiesce = process.env['BILLING_WRITE_QUIESCE'];
  const prevGeminiKey = process.env['GEMINI_API_KEY'];
  delete process.env['BILLING_WRITE_QUIESCE'];
  process.env['GEMINI_API_KEY'] = 'test-key-m1';

  const auth = makeAuthOptions('admin');
  const spy = createTestRepo({
    onReserveAiCredits: async () => {
      throw createBillingMaintenanceError('reserve_ai_credits');
    },
  });
  spy.balances.set(auth.userId, {
    userId: auth.userId,
    balance: 100,
    monthlyAllowance: 100,
    periodKey: getCurrentPeriodKey(),
    updatedAt: new Date().toISOString(),
  });
  spy.subs.set(`sub-${auth.userId}`, {
    id: `sub-${auth.userId}`,
    userId: auth.userId,
    userEmail: auth.email,
    planId: 'pro',
    billingCycle: 'monthly',
    status: 'active',
    provider: 'internal',
    providerSubscriptionId: null,
    currentPeriodStart: new Date().toISOString(),
    currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  setBillingRepositoryForTests(spy.repo);
  try {
    const app = createApp({
      verifyToken: auth.verifyToken,
      resolveUserRole: auth.resolveUserRole,
    });

    await withServer(app, async (baseUrl) => {
      // 1) POST /api/ai/chat reservation catch block
      const aiRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok',
          Origin: 'http://localhost:3000',
          'Idempotency-Key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hello', mode: 'ask' }),
      });
      assert.strictEqual(aiRes.status, 503);
      assert.strictEqual(aiRes.headers.get('retry-after'), String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS));
      assert.strictEqual(aiRes.headers.get('cache-control'), 'no-store');
      assert.strictEqual(aiRes.headers.get('x-billing-maintenance'), '1');
      assert.match(aiRes.headers.get('content-type') || '', /application\/json/);
      const aiJson = (await aiRes.json()) as { ok?: boolean; code?: string; retryAfterSeconds?: number; error?: string };
      assert.strictEqual(aiJson.ok, false);
      assert.strictEqual(aiJson.code, BILLING_MAINTENANCE_CODE);
      assert.strictEqual(aiJson.error, BILLING_MAINTENANCE_MESSAGE);
      assert.strictEqual(aiJson.retryAfterSeconds, BILLING_MAINTENANCE_RETRY_AFTER_SECONDS);

      // 2) POST /api/database/ai/generate reservation catch block
      const dbRes = await fetch(`${baseUrl}/api/database/ai/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok',
          Origin: 'http://localhost:3000',
          'Idempotency-Key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({ prompt: 'create users table' }),
      });
      assert.strictEqual(dbRes.status, 503);
      assert.strictEqual(dbRes.headers.get('retry-after'), String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS));
      assert.strictEqual(dbRes.headers.get('cache-control'), 'no-store');
      assert.strictEqual(dbRes.headers.get('x-billing-maintenance'), '1');
      const dbJson = (await dbRes.json()) as { ok?: boolean; code?: string; retryAfterSeconds?: number };
      assert.strictEqual(dbJson.ok, false);
      assert.strictEqual(dbJson.code, BILLING_MAINTENANCE_CODE);
      assert.strictEqual(dbJson.retryAfterSeconds, BILLING_MAINTENANCE_RETRY_AFTER_SECONDS);
    });

    // 3) POST /api/ai/chat SSE maintenance error after flushHeaders()
    const streamSpy = createTestRepo();
    streamSpy.balances.set(auth.userId, {
      userId: auth.userId,
      balance: 100,
      monthlyAllowance: 100,
      periodKey: getCurrentPeriodKey(),
      updatedAt: new Date().toISOString(),
    });
    streamSpy.subs.set(`sub-${auth.userId}`, {
      id: `sub-${auth.userId}`,
      userId: auth.userId,
      userEmail: auth.email,
      planId: 'pro',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'internal',
      providerSubscriptionId: null,
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setBillingRepositoryForTests(streamSpy.repo);

    const failingGemini = {
      interactions: {
        async create() {
          throw createBillingMaintenanceError('stream_secret_internal_detail');
        },
      },
    } as unknown as GeminiInteractionsClient;
    const sseApp = createApp({
      verifyToken: auth.verifyToken,
      resolveUserRole: auth.resolveUserRole,
      geminiClientOverride: failingGemini,
    });
    await withServer(sseApp, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok',
          Origin: 'http://localhost:3000',
          'Idempotency-Key': `idem-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hello SSE', mode: 'ask' }),
      });
      assert.strictEqual(res.status, 200);
      const sseText = await res.text();
      assert.match(sseText, /event:\s*error/);
      assert.match(sseText, /"code":"BILLING_MAINTENANCE"/);
      assert.match(sseText, /"retryAfterSeconds":30/);
      assert.ok(!sseText.includes('stream_secret_internal_detail'));
      assert.ok(streamSpy.writes.some((w) => w.startsWith('releaseAiCreditReservation:')));
      const health = (await (await fetch(`${baseUrl}/api/health`)).json()) as {
        inFlightBillingWrites: number;
      };
      assert.strictEqual(health.inFlightBillingWrites, 0);
    });

    // 4) POST /api/cloud/workspaces/start catch block emits standardized 503 maintenance response
    let getUsageCalls = 0;
    const cloudSpy = createTestRepo({
      onGetUsageRecord: async () => {
        getUsageCalls += 1;
        if (getUsageCalls >= 2) {
          throw createBillingMaintenanceError('cloud_start_secret_detail');
        }
      },
    });
    cloudSpy.subs.set(`sub-${auth.userId}`, {
      id: `sub-${auth.userId}`,
      userId: auth.userId,
      userEmail: auth.email,
      planId: 'pro',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'internal',
      providerSubscriptionId: null,
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: new Date(Date.now() + 86400_000).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setBillingRepositoryForTests(cloudSpy.repo);
    await withServer(app, async (baseUrl) => {
      const cloudRes = await fetch(`${baseUrl}/api/cloud/workspaces/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          projectId: 'proj-m1',
          projectName: 'M1 Test',
          files: [{ path: 'index.html', content: '<h1>hi</h1>' }],
        }),
      });
      assert.strictEqual(cloudRes.status, 503);
      assert.strictEqual(
        cloudRes.headers.get('retry-after'),
        String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS)
      );
      assert.strictEqual(cloudRes.headers.get('cache-control'), 'no-store');
      assert.strictEqual(cloudRes.headers.get('x-billing-maintenance'), '1');
      const cloudJson = (await cloudRes.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        retryAfterSeconds?: number;
      };
      assert.strictEqual(cloudJson.ok, false);
      assert.strictEqual(cloudJson.code, BILLING_MAINTENANCE_CODE);
      assert.strictEqual(cloudJson.error, BILLING_MAINTENANCE_MESSAGE);
      assert.strictEqual(cloudJson.retryAfterSeconds, BILLING_MAINTENANCE_RETRY_AFTER_SECONDS);
    });
  } finally {
    setBillingRepositoryForTests(null);
    if (prevQuiesce !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prevQuiesce;
    else delete process.env['BILLING_WRITE_QUIESCE'];
    if (prevGeminiKey !== undefined) process.env['GEMINI_API_KEY'] = prevGeminiKey;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('M-3: Startup schema synchronization is skipped while BILLING_WRITE_QUIESCE=true', async () => {
  const prevQuiesce = process.env['BILLING_WRITE_QUIESCE'];
  const prevDbUrl = process.env['SUPABASE_DB_URL'];
  const globalState = globalThis as typeof globalThis & { __pfPgSchemaReady?: boolean };
  const prevReady = globalState.__pfPgSchemaReady;

  process.env['BILLING_WRITE_QUIESCE'] = 'true';
  process.env['SUPABASE_DB_URL'] = 'postgres://invalid:invalid@127.0.0.1:1/never_connect';
  globalState.__pfPgSchemaReady = false;

  const warnings: unknown[] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args);
  };

  try {
    await syncBillingToPostgresIfConfigured();
    assert.strictEqual(globalState.__pfPgSchemaReady, false);
    assert.strictEqual(warnings.length, 0, 'Sync must return early before attempting DB connection');

    const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    assert.match(
      serverSource,
      /if \(!isBillingWriteQuiesceEnabled\(\)\) \{\s*void syncBillingToPostgresIfConfigured\(\);\s*\}/
    );
  } finally {
    console.warn = origWarn;
    globalState.__pfPgSchemaReady = prevReady;
    if (prevQuiesce !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prevQuiesce;
    else delete process.env['BILLING_WRITE_QUIESCE'];
    if (prevDbUrl !== undefined) process.env['SUPABASE_DB_URL'] = prevDbUrl;
    else delete process.env['SUPABASE_DB_URL'];
  }
});

test('H-1C & M-2: Nginx proxy config has active headers/JSON handler and runbook addresses old-instance GET & multi-instance draining with all 21 rules', () => {
  const proxyConf = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/billing-maintenance-proxy.example.conf'),
    'utf8'
  );
  const runbook = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/phase-3.1.15-cutover.md'),
    'utf8'
  );

  // Active (uncommented) Nginx directives required for H-1C
  const activeLines = proxyConf
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
  assert.ok(activeLines.includes('error_page 503 @billing_maintenance;'));
  assert.ok(activeLines.includes('location @billing_maintenance {'));
  assert.ok(activeLines.includes('default_type application/json;'));
  assert.ok(activeLines.includes('add_header Retry-After 30 always;'));
  assert.ok(activeLines.includes('add_header Cache-Control "no-store" always;'));
  assert.ok(activeLines.includes('add_header X-Billing-Maintenance 1 always;'));
  assert.ok(
    activeLines.some((l) => l.includes('return 503') && l.includes('"code":"BILLING_MAINTENANCE"'))
  );
  assert.match(proxyConf, /pre-H-1/i);
  assert.match(proxyConf, /authenticated GET/i);

  // M-2 + H-1B multi-instance drain & GET requirements in runbook
  assert.match(runbook, /per-process in-memory counters/i);
  assert.match(runbook, /single `GET \/api\/health` response.*does \*\*NOT\*\* prove fleet-wide draining/i);
  assert.match(runbook, /pre-H-1 instances/i);
  assert.match(runbook, /authenticated non-health `GET` requests/i);
  assert.match(runbook, /withBillingWriteAdmission/);
  assert.match(runbook, /syncBillingToPostgresIfConfigured/);
  assert.match(runbook, /inFlightHttpBillingRequests/);
  assert.match(runbook, /inFlightBillingOperations/);

  // All 21 mutation rules remain protected and synchronized
  const manifest = getBillingWriteQuiesceManifest();
  assert.strictEqual(BILLING_WRITE_QUIESCE_RULES.length, 21);
  assert.strictEqual(manifest.rules.length, 21);
  for (const rule of manifest.rules) {
    const samplePath = rule.path.replace(/:[^/]+/g, 'sample-id');
    assert.strictEqual(
      isBillingWriteQuiesceRoute(rule.method, samplePath),
      true,
      `Expected ${rule.method} ${samplePath} to be gated`
    );
    assert.ok(runbook.includes(`- \`${rule.method} ${rule.path}\``));
    const patternBody = rule.path
      .replace(/^\//, '')
      .replace(/\//g, '/+')
      .replace(/:[^/]+/g, '[^/]+');
    assert.ok(proxyConf.includes(`^/+${patternBody}/*$`));
  }
});
