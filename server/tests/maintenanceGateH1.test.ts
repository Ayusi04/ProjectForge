import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import type express from 'express';
import { createApp } from '../../server.ts';
import type { RoleResolver, TokenVerifier } from '../middleware/authMiddleware.ts';
import {
  BILLING_MAINTENANCE_CODE,
  BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
  BILLING_WRITE_QUIESCE_RULES,
  getBillingWriteQuiesceManifest,
  isBillingMaintenanceError,
  isBillingWriteQuiesceRoute,
  normalizeQuiescePath,
} from '../middleware/billingWriteQuiesce.ts';
import {
  updatePlanLimitsByAdmin,
  updateUserAdminRole,
} from '../services/adminService.ts';
import {
  ensureUserBillingAccount,
  getCurrentPeriodKey,
  getDefaultPlans,
  setBillingRepositoryForTests,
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
  adminAdjustCredits,
  consumeCredits,
  getUserCreditBalance,
  grantPlanCredits,
} from '../services/creditService.ts';
import {
  issueInvoiceForPayment,
  markInvoiceRefunded,
} from '../services/invoiceService.ts';
import {
  handleRazorpayWebhook,
  handleStripeWebhook,
  initiateCheckout,
  issueRefundForPayment,
  verifyClientPaymentReturn,
} from '../services/paymentService.ts';
import {
  activatePaidOrVerifiedSubscription,
  cancelUserSubscription,
  downgradeToFreePlan,
  getActiveSubscription,
  renewUserSubscription,
} from '../services/subscriptionService.ts';
import {
  assertAndRecordDeployment,
  assertCanCreateProject,
  getOrCreateMonthlyUsage,
  recordCloudUsage,
  releaseAiCreditReservationForRequest,
  reserveAiCreditsForRequest,
  settleAiUsageForRequest,
  syncProjectMetrics,
} from '../services/usageService.ts';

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

interface SpyRepoResult {
  repo: BillingRepository;
  writes: string[];
  roles: Map<string, AdminRoleRecord>;
  subs: Map<string, UserSubscriptionRecord>;
  balances: Map<string, CreditBalanceRecord>;
  usage: Map<string, UsageRecord>;
  txs: CreditTransactionRecord[];
  plans: Map<string, SubscriptionPlanRecord>;
  payments: Map<string, PaymentRecord>;
  invoices: Map<string, InvoiceRecord>;
}

function createSpyBillingRepository(): SpyRepoResult {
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

  const recordWrite = (name: string) => {
    writes.push(name);
  };

  const repo: BillingRepository = {
    isPersistentDb: false,
    async listPlans() {
      return Array.from(plans.values());
    },
    async getPlanById(planId) {
      return plans.get(planId) ?? null;
    },
    async updatePlan(planId, updated) {
      recordWrite(`updatePlan:${planId}`);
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
      recordWrite(`upsertAdminRole:${record.userId}`);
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
      recordWrite(`insertSubscription:${sub.userId}`);
      subs.set(sub.id, { ...sub });
      return { ...sub };
    },
    async cancelActiveSubscriptions(userId, canceledAt) {
      recordWrite(`cancelActiveSubscriptions:${userId}`);
      for (const [id, s] of subs.entries()) {
        if (s.userId === userId && s.status === 'active') {
          subs.set(id, { ...s, status: 'canceled', canceledAt, updatedAt: canceledAt });
        }
      }
    },
    async updateSubscription(id, patch) {
      recordWrite(`updateSubscription:${id}`);
      const existing = subs.get(id);
      if (!existing) throw new Error('Sub not found');
      const next = { ...existing, ...patch };
      subs.set(id, next);
      return { ...next };
    },
    async insertPayment(payment) {
      recordWrite(`insertPayment:${payment.id}`);
      payments.set(payment.id, { ...payment });
      return { ...payment };
    },
    async updatePayment(id, patch) {
      recordWrite(`updatePayment:${id}`);
      const existing = payments.get(id);
      if (!existing) throw new Error('Payment not found');
      const next = { ...existing, ...patch };
      payments.set(id, next);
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
      recordWrite(`insertInvoice:${invoice.id}`);
      invoices.set(invoice.id, { ...invoice });
      return { ...invoice };
    },
    async markInvoicesRefundedByPaymentId(paymentId) {
      recordWrite(`markInvoicesRefundedByPaymentId:${paymentId}`);
      for (const [id, i] of invoices.entries()) {
        if (i.paymentId === paymentId) invoices.set(id, { ...i, status: 'refunded' });
      }
    },
    async getUsageRecord(userId, periodKey) {
      return usage.get(`${userId}:${periodKey}`) ?? null;
    },
    async listUsageRecords(userId, periodKey) {
      return Array.from(usage.values()).filter(
        (u) => (!userId || u.userId === userId) && (!periodKey || u.periodKey === periodKey)
      );
    },
    async insertOrGetUsageRecord(record) {
      recordWrite(`insertOrGetUsageRecord:${record.userId}:${record.periodKey}`);
      const key = `${record.userId}:${record.periodKey}`;
      const existing = usage.get(key);
      if (existing) return { ...existing };
      usage.set(key, { ...record });
      return { ...record };
    },
    async updateUsageRecord(id, patch) {
      recordWrite(`updateUsageRecord:${id}`);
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
      recordWrite(`insertCreditBalanceIfMissing:${record.userId}`);
      const existing = balances.get(record.userId);
      if (existing) return { created: false, record: { ...existing } };
      balances.set(record.userId, { ...record });
      return { created: true, record: { ...record } };
    },
    async rolloverCreditBalanceIfPeriodMatches(userId, prevPeriodKey, nextRecord) {
      recordWrite(`rolloverCreditBalanceIfPeriodMatches:${userId}`);
      const existing = balances.get(userId);
      if (!existing || existing.periodKey !== prevPeriodKey) {
        return { updated: false, record: existing ? { ...existing } : { ...nextRecord } };
      }
      balances.set(userId, { ...nextRecord });
      return { updated: true, record: { ...nextRecord } };
    },
    async upsertCreditBalance(record) {
      recordWrite(`upsertCreditBalance:${record.userId}`);
      balances.set(record.userId, { ...record });
      return { ...record };
    },
    async conditionalDeductCredits(userId, amount, updatedAt) {
      recordWrite(`conditionalDeductCredits:${userId}`);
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
      recordWrite(`insertCreditTransaction:${tx.userId}:${tx.kind}`);
      txs.push({ ...tx });
      return { ...tx };
    },
    async getBillingEventByEventId(eventId) {
      return events.get(eventId) ?? null;
    },
    async insertBillingEventIdempotent(event) {
      recordWrite(`insertBillingEventIdempotent:${event.eventId}`);
      if (events.has(event.eventId)) {
        return { inserted: false, event: { ...events.get(event.eventId)! } };
      }
      events.set(event.eventId, { ...event });
      return { inserted: true, event: { ...event } };
    },
    async reserveAiCredits(input) {
      recordWrite(`reserveAiCredits:${input.userId}:${input.requestId}`);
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
      };
    },
    async extendAiCreditReservation(_userId, requestId) {
      const r = reservations.get(requestId);
      if (!r) return { ok: false, extended: false, code: 'RESERVATION_NOT_FOUND' };
      return { ok: true, extended: true, status: r.status };
    },
    async settleAiUsage(input) {
      recordWrite(`settleAiUsage:${input.userId}:${input.requestId}`);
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
      recordWrite(`releaseAiCreditReservation:${userId}:${requestId}`);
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
      recordWrite(`adjustUserCreditsAtomic:${input.userId}:${input.kind}`);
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
        delta: input.mode === 'floor_grant' ? input.amount : input.amount,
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
      recordWrite(`incrementCloudUsageAtomic:${userId}`);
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
      recordWrite(`assertAndRecordDeploymentAtomic:${userId}`);
      const key = `${userId}:${periodKey}`;
      const existing = usage.get(key);
      const count = existing?.deploymentsCount ?? 0;
      if (count >= maxDeployments) {
        return { ok: false, code: 'DEPLOYMENT_LIMIT_EXCEEDED', deploymentsCount: count };
      }
      const id = existing?.id ?? crypto.randomUUID();
      usage.set(key, {
        id,
        userId,
        periodKey,
        aiTokens: existing?.aiTokens ?? 0,
        aiGenerations: existing?.aiGenerations ?? 0,
        aiProviderUsage: existing?.aiProviderUsage ?? {},
        cloudExecutionMinutes: existing?.cloudExecutionMinutes ?? 0,
        workspaceHours: existing?.workspaceHours ?? 0,
        storageMb: existing?.storageMb ?? 0,
        deploymentsCount: count + 1,
        projectCount: existing?.projectCount ?? 0,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true, id, deploymentsCount: count + 1 };
    },
  };

  return { repo, writes, roles, subs, balances, usage, txs, plans, payments, invoices };
}

function makeAuthHooks() {
  const users: Record<
    string,
    { userId: string; email: string; displayName: string; role: 'user' | 'admin' }
  > = {
    'tok-new-user': {
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'new@example.test',
      displayName: 'New User',
      role: 'user',
    },
    'tok-existing-user': {
      userId: '22222222-2222-4222-8222-222222222222',
      email: 'existing@example.test',
      displayName: 'Renamed Display',
      role: 'user',
    },
    'tok-admin': {
      userId: '33333333-3333-4333-8333-333333333333',
      email: 'admin@example.test',
      displayName: 'Admin User',
      role: 'admin',
    },
  };

  const verifyToken: TokenVerifier = async (token) => {
    const u = users[token];
    if (!u) return null;
    return {
      userId: u.userId,
      email: u.email,
      displayName: u.displayName,
      emailConfirmed: true,
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
  };

  const resolveUserRole: RoleResolver = async (claims) => {
    const match = Object.values(users).find((u) => u.userId === claims.userId);
    return match?.role ?? 'user';
  };

  return { verifyToken, resolveUserRole, users };
}

test('H-1.1: All 21 direct mutation routes (POST + PATCH) return 503 during maintenance and resist bypass variants', async () => {
  const prev = process.env['BILLING_WRITE_QUIESCE'];
  process.env['BILLING_WRITE_QUIESCE'] = 'true';
  try {
    const app = createApp();
    await withServer(app, async (baseUrl) => {
      const gatedRequests: Array<{ method: 'POST' | 'PATCH'; route: string }> = [
        // Original 13 C-1 routes
        { method: 'POST', route: '/api/ai/chat' },
        { method: 'POST', route: '/api/database/ai/generate' },
        { method: 'POST', route: '/api/cloud/workspaces/start' },
        { method: 'POST', route: '/api/cloud/workspaces/proj-1/exec' },
        { method: 'POST', route: '/api/deployments' },
        { method: 'POST', route: '/api/billing/subscription/downgrade-free' },
        { method: 'POST', route: '/api/billing/subscription/cancel' },
        { method: 'POST', route: '/api/billing/subscription/renew' },
        { method: 'POST', route: '/api/billing/checkout' },
        { method: 'POST', route: '/api/billing/verify-payment' },
        { method: 'POST', route: '/api/billing/webhooks/stripe' },
        { method: 'POST', route: '/api/billing/webhooks/razorpay' },
        { method: 'POST', route: '/api/admin/users/u-1/credits' },
        // Newly protected H-1 routes
        { method: 'POST', route: '/api/admin/payments/pay_123/refund' },
        { method: 'POST', route: '/api/usage/record-deployment' },
        { method: 'POST', route: '/api/usage/sync-metrics' },
        { method: 'POST', route: '/api/usage/check-project' },
        { method: 'POST', route: '/api/projects' },
        { method: 'POST', route: '/api/projects/import-local' },
        { method: 'PATCH', route: '/api/admin/plans/pro' },
        { method: 'POST', route: '/api/admin/users/u-1/role' },
        // Bypass variants (casing, duplicate slashes, trailing slashes, query strings, parameterized IDs)
        { method: 'POST', route: '/API//ADMIN///PAYMENTS//PAY_XYZ//REFUND///' },
        { method: 'POST', route: '/api/Usage/Record-Deployment/' },
        { method: 'POST', route: '/api//usage//sync-metrics///?source=ui' },
        { method: 'POST', route: '/API/USAGE/CHECK-PROJECT/' },
        { method: 'POST', route: '/API//PROJECTS///' },
        { method: 'POST', route: '/api/Projects/Import-Local/' },
        { method: 'PATCH', route: '/API//ADMIN///PLANS//ENTERPRISE///' },
        { method: 'POST', route: '/api/ADMIN/users/USER-99/ROLE/' },
      ];

      for (const req of gatedRequests) {
        const res = await fetch(`${baseUrl}${req.route}`, {
          method: req.method,
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
          body: '{}',
        });
        assert.strictEqual(
          res.status,
          503,
          `Expected 503 for ${req.method} ${req.route}, got ${res.status}`
        );
        assert.strictEqual(
          res.headers.get('retry-after'),
          String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS)
        );
        assert.strictEqual(res.headers.get('cache-control'), 'no-store');
        assert.strictEqual(res.headers.get('x-billing-maintenance'), '1');
        const body = (await res.json()) as {
          ok?: boolean;
          code?: string;
          retryAfterSeconds?: number;
        };
        assert.strictEqual(body.ok, false);
        assert.strictEqual(body.code, BILLING_MAINTENANCE_CODE);
        assert.strictEqual(body.retryAfterSeconds, BILLING_MAINTENANCE_RETRY_AFTER_SECONDS);
      }

      // Wrong HTTP methods must NOT falsely match
      assert.strictEqual(isBillingWriteQuiesceRoute('POST', '/api/admin/plans/pro'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('GET', '/api/admin/plans/pro'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('GET', '/api/projects'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('PATCH', '/api/projects/p-1'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('DELETE', '/api/projects/p-1'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('GET', '/api/usage/sync-metrics'), false);
      assert.strictEqual(
        isBillingWriteQuiesceRoute('GET', '/api/admin/payments/pay_1/refund'),
        false
      );
      assert.strictEqual(
        normalizeQuiescePath('/API//Admin//Plans/Pro///?tab=limits'),
        '/api/admin/plans/pro'
      );
    });
  } finally {
    if (prev !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prev;
    else delete process.env['BILLING_WRITE_QUIESCE'];
  }
});

test('H-1.2: Indirect auth-triggered writes, rollover, subscription init, usage init, and ledger writes are completely suppressed during maintenance', async () => {
  const prev = process.env['BILLING_WRITE_QUIESCE'];
  const spy = createSpyBillingRepository();
  setBillingRepositoryForTests(spy.repo);
  const { verifyToken, resolveUserRole, users } = makeAuthHooks();

  // Seed existing user with stale periodKey (must NOT roll over) and changed displayName (must NOT upsert)
  const existingId = users['tok-existing-user'].userId;
  const adminId = users['tok-admin'].userId;
  const now = new Date().toISOString();
  spy.roles.set(existingId, {
    userId: existingId,
    email: 'existing@example.test',
    displayName: 'Old Display Name',
    role: 'user',
    grantedBy: null,
    createdAt: now,
    updatedAt: now,
  });
  spy.balances.set(existingId, {
    userId: existingId,
    balance: 7,
    monthlyAllowance: 25,
    periodKey: '2020-01',
    updatedAt: now,
  });
  spy.roles.set(adminId, {
    userId: adminId,
    email: 'admin@example.test',
    displayName: 'Admin User',
    role: 'admin',
    grantedBy: 'system',
    createdAt: now,
    updatedAt: now,
  });

  process.env['BILLING_WRITE_QUIESCE'] = 'true';
  try {
    const app = createApp({ verifyToken, resolveUserRole });
    await withServer(app, async (baseUrl) => {
      // 1. Brand-new user hits GET /api/auth/session & GET /api/billing/overview -> 0 writes!
      const sessNew = await fetch(`${baseUrl}/api/auth/session`, {
        headers: { Authorization: 'Bearer tok-new-user' },
      });
      assert.strictEqual(sessNew.status, 200);
      const sessNewJson = (await sessNew.json()) as { user?: { userId?: string; role?: string } };
      assert.strictEqual(sessNewJson.user?.userId, users['tok-new-user'].userId);
      assert.strictEqual(sessNewJson.user?.role, 'user');

      const overviewNew = await fetch(`${baseUrl}/api/billing/overview`, {
        headers: { Authorization: 'Bearer tok-new-user' },
      });
      assert.strictEqual(overviewNew.status, 200);
      const overviewNewJson = (await overviewNew.json()) as {
        credits?: { balance?: number };
        subscription?: { planId?: string };
      };
      assert.strictEqual(overviewNewJson.credits?.balance, 0);
      assert.strictEqual(overviewNewJson.subscription?.planId, 'free');

      // 2. Existing user with changed displayName + stale periodKey hits GET /api/billing/overview -> 0 writes, no rollover!
      const overviewExisting = await fetch(`${baseUrl}/api/billing/overview`, {
        headers: { Authorization: 'Bearer tok-existing-user' },
      });
      assert.strictEqual(overviewExisting.status, 200);
      const overviewExistingJson = (await overviewExisting.json()) as {
        credits?: { balance?: number };
      };
      assert.strictEqual(overviewExistingJson.credits?.balance, 7);
      assert.strictEqual(spy.balances.get(existingId)?.periodKey, '2020-01');
      assert.strictEqual(spy.roles.get(existingId)?.displayName, 'Old Display Name');

      // 3. Regular user cannot access admin route during maintenance (RBAC preserved)
      const forbidden = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: 'Bearer tok-existing-user' },
      });
      assert.strictEqual(forbidden.status, 403);

      // 4. Admin lists users (internally calls getUserCreditBalance for every user) -> 0 writes!
      const adminUsers = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: 'Bearer tok-admin' },
      });
      assert.strictEqual(adminUsers.status, 200);

      // 5. Direct helper invocations remain read-only during maintenance
      await ensureUserBillingAccount({
        userId: '44444444-4444-4444-8444-444444444444',
        email: 'direct@example.test',
      });
      const balRead = await getUserCreditBalance(existingId);
      assert.strictEqual(balRead.balance, 7);
      assert.strictEqual(balRead.periodKey, '2020-01');
      const subRead = await getActiveSubscription(users['tok-new-user'].userId);
      assert.strictEqual(subRead.planId, 'free');
      const usageRead = await getOrCreateMonthlyUsage(users['tok-new-user'].userId);
      assert.strictEqual(usageRead.deploymentsCount, 0);

      assert.deepStrictEqual(
        spy.writes,
        [],
        `Expected ZERO billing writes during maintenance, observed: ${spy.writes.join(', ')}`
      );
      assert.strictEqual(spy.txs.length, 0);
      assert.strictEqual(spy.subs.size, 0);
      assert.strictEqual(spy.usage.size, 0);
      assert.strictEqual(spy.roles.has(users['tok-new-user'].userId), false);
    });
  } finally {
    setBillingRepositoryForTests(null);
    if (prev !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prev;
    else delete process.env['BILLING_WRITE_QUIESCE'];
  }
});

test('H-1.3: All mutation services fail closed with 503 BILLING_MAINTENANCE while in-flight AI drain remains possible', async () => {
  const prev = process.env['BILLING_WRITE_QUIESCE'];
  const spy = createSpyBillingRepository();
  setBillingRepositoryForTests(spy.repo);
  const userId = '55555555-5555-4555-8555-555555555555';
  const now = new Date().toISOString();
  const currentPeriod = getCurrentPeriodKey();

  try {
    // Seed an active pre-maintenance AI reservation while gate is OFF
    delete process.env['BILLING_WRITE_QUIESCE'];
    spy.balances.set(userId, {
      userId,
      balance: 20,
      monthlyAllowance: 25,
      periodKey: currentPeriod,
      updatedAt: now,
    });
    const inFlightReqId = `req_${crypto.randomUUID()}`;
    await reserveAiCreditsForRequest({
      userId,
      requestId: inFlightReqId,
      endpoint: 'ai_chat',
      modelId: 'gemini-2.5-flash',
      providerId: 'gemini',
      reserveAmount: 2,
    });
    const inFlightReleaseReqId = `req_${crypto.randomUUID()}`;
    await reserveAiCreditsForRequest({
      userId,
      requestId: inFlightReleaseReqId,
      endpoint: 'ai_chat',
      modelId: 'gemini-2.5-flash',
      providerId: 'gemini',
      reserveAmount: 1,
    });
    spy.writes.length = 0;

    // Flip maintenance ON
    process.env['BILLING_WRITE_QUIESCE'] = 'true';

    const plan = getDefaultPlans()[0];
    const dummyPayment: PaymentRecord = {
      id: 'pay_dummy',
      userId,
      userEmail: 'u@example.test',
      subscriptionId: null,
      planId: 'pro',
      billingCycle: 'monthly',
      provider: 'stripe',
      providerOrderOrSessionId: 'cs_dummy',
      providerPaymentId: 'pi_dummy',
      amountCents: 2900,
      currency: 'usd',
      status: 'succeeded',
      failureReason: null,
      refundedAmountCents: 0,
      refundedAt: null,
      verifiedAt: now,
      createdAt: now,
    };
    const dummySub: UserSubscriptionRecord = {
      id: 'sub_dummy',
      userId,
      userEmail: 'u@example.test',
      planId: 'pro',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'stripe',
      providerSubscriptionId: null,
      currentPeriodStart: now,
      currentPeriodEnd: now,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const blockedCalls: Array<() => Promise<unknown>> = [
      () => grantPlanCredits(userId, 25, 'ref-1', 'Grant'),
      () =>
        consumeCredits({
          userId,
          amount: 1,
          kind: 'ai_usage',
          referenceId: null,
          description: 'Use',
        }),
      () =>
        adminAdjustCredits({
          userId,
          delta: 5,
          adminEmail: 'admin@example.test',
          reason: 'Bonus',
        }),
      () =>
        activatePaidOrVerifiedSubscription({
          userId,
          userEmail: 'u@example.test',
          planId: 'pro',
          billingCycle: 'monthly',
          provider: 'stripe',
        }),
      () => downgradeToFreePlan(userId, 'u@example.test'),
      () => cancelUserSubscription({ userId, userEmail: 'u@example.test' }),
      () => renewUserSubscription(userId, 'u@example.test'),
      () =>
        reserveAiCreditsForRequest({
          userId,
          requestId: 'req_new_blocked',
          endpoint: 'ai_chat',
          modelId: 'gemini-2.5-flash',
          providerId: 'gemini',
          reserveAmount: 1,
        }),
      () => recordCloudUsage(userId, 2),
      () => assertCanCreateProject(userId, 0),
      () => syncProjectMetrics({ userId, projectCount: 2, storageMb: 10 }),
      () => assertAndRecordDeployment(userId),
      () =>
        updateUserAdminRole({
          targetUserId: userId,
          nextRole: 'admin',
          actorUserId: 'admin-1',
          actorEmail: 'admin@example.test',
        }),
      () => updatePlanLimitsByAdmin('pro', { maxProjects: 99 }),
      () =>
        initiateCheckout({
          userId,
          userEmail: 'u@example.test',
          planId: 'pro',
          billingCycle: 'monthly',
          provider: 'stripe',
        }),
      () =>
        verifyClientPaymentReturn({
          userId,
          provider: 'stripe',
          orderOrSessionId: 'cs_dummy',
          payload: {},
        }),
      () => handleStripeWebhook(Buffer.from('{}'), 't=1,v1=x'),
      () => handleRazorpayWebhook(Buffer.from('{}'), 'x'),
      () => issueRefundForPayment('pay_dummy', 'test'),
      () => issueInvoiceForPayment({ payment: dummyPayment, subscription: dummySub, plan }),
      () => markInvoiceRefunded('pay_dummy'),
    ];

    for (const call of blockedCalls) {
      await assert.rejects(call, (err: unknown) => {
        assert.ok(isBillingMaintenanceError(err), `Expected BILLING_MAINTENANCE error, got ${err}`);
        assert.strictEqual(err.status, 503);
        assert.strictEqual(err.code, BILLING_MAINTENANCE_CODE);
        assert.strictEqual(err.retryAfterSeconds, BILLING_MAINTENANCE_RETRY_AFTER_SECONDS);
        return true;
      });
    }

    assert.deepStrictEqual(
      spy.writes,
      [],
      `Expected ZERO mutations from blocked service calls, got: ${spy.writes.join(', ')}`
    );

    // Pre-existing in-flight AI reservations can still cleanly settle or release during drain
    const settled = await settleAiUsageForRequest({
      userId,
      requestId: inFlightReqId,
      periodKey: currentPeriod,
      modelId: 'gemini-2.5-flash',
      providerId: 'gemini',
      inputChars: 100,
      outputChars: 200,
    });
    assert.ok(settled.creditsDeducted >= 1);

    const released = await releaseAiCreditReservationForRequest({
      userId,
      requestId: inFlightReleaseReqId,
      reason: 'drain_abort',
    });
    assert.strictEqual(released.status, 'released');
  } finally {
    setBillingRepositoryForTests(null);
    if (prev !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prev;
    else delete process.env['BILLING_WRITE_QUIESCE'];
  }
});

test('H-1.4: Protected operations work normally when maintenance is disabled', async () => {
  const prev = process.env['BILLING_WRITE_QUIESCE'];
  delete process.env['BILLING_WRITE_QUIESCE'];
  const spy = createSpyBillingRepository();
  setBillingRepositoryForTests(spy.repo);
  const { verifyToken, resolveUserRole, users } = makeAuthHooks();

  const adminId = users['tok-admin'].userId;
  const userId = users['tok-existing-user'].userId;
  const now = new Date().toISOString();
  spy.roles.set(adminId, {
    userId: adminId,
    email: 'admin@example.test',
    displayName: 'Admin User',
    role: 'admin',
    grantedBy: 'system',
    createdAt: now,
    updatedAt: now,
  });
  spy.roles.set(userId, {
    userId,
    email: 'existing@example.test',
    displayName: 'Existing User',
    role: 'user',
    grantedBy: null,
    createdAt: now,
    updatedAt: now,
  });
  // Stale balance periodKey should roll over normally when maintenance is OFF
  spy.balances.set(userId, {
    userId,
    balance: 2,
    monthlyAllowance: 25,
    periodKey: '2020-01',
    updatedAt: now,
  });

  try {
    const app = createApp({ verifyToken, resolveUserRole });
    await withServer(app, async (baseUrl) => {
      // Usage sync-metrics works normally
      const syncRes = await fetch(`${baseUrl}/api/usage/sync-metrics`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-existing-user',
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ projectCount: 2, storageMb: 12.5 }),
      });
      assert.strictEqual(syncRes.status, 200);
      const syncJson = (await syncRes.json()) as { ok?: boolean; usage?: { projectCount?: number } };
      assert.strictEqual(syncJson.ok, true);
      assert.strictEqual(syncJson.usage?.projectCount, 2);

      // Usage check-project works normally
      const checkRes = await fetch(`${baseUrl}/api/usage/check-project`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-existing-user',
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ currentCount: 0 }),
      });
      assert.strictEqual(checkRes.status, 200);

      // Usage record-deployment works normally
      const depRes = await fetch(`${baseUrl}/api/usage/record-deployment`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-existing-user',
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
      });
      assert.strictEqual(depRes.status, 200);

      // PATCH /api/admin/plans/pro works normally for admin and is rejected for non-admin
      const nonAdminPatch = await fetch(`${baseUrl}/api/admin/plans/pro`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer tok-existing-user',
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ maxProjects: 50 }),
      });
      assert.strictEqual(nonAdminPatch.status, 403);

      const adminPatch = await fetch(`${baseUrl}/api/admin/plans/pro`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer tok-admin',
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ maxProjects: 50 }),
      });
      assert.strictEqual(adminPatch.status, 200);
      assert.strictEqual(spy.plans.get('pro')?.maxProjects, 50);

      // Rollover works normally when maintenance is OFF
      const rolled = await getUserCreditBalance(userId);
      assert.strictEqual(rolled.periodKey, getCurrentPeriodKey());
      assert.ok(spy.txs.some((t) => t.userId === userId && t.kind === 'plan_grant'));
    });
  } finally {
    setBillingRepositoryForTests(null);
    if (prev !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prev;
    else delete process.env['BILLING_WRITE_QUIESCE'];
  }
});

test('H-1.5: Exact manifest parity across middleware, proxy config, and cutover runbook (methods + paths)', () => {
  const manifest = getBillingWriteQuiesceManifest();
  assert.strictEqual(manifest.rules.length, BILLING_WRITE_QUIESCE_RULES.length);
  assert.strictEqual(manifest.rules.length, 21);

  const proxyConf = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/billing-maintenance-proxy.example.conf'),
    'utf8'
  );
  const runbook = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/phase-3.1.15-cutover.md'),
    'utf8'
  );

  // Confirm PATCH rule specifically appears as PATCHHIT in proxy config and PATCH in runbook
  assert.match(proxyConf, /if \(\$request_method = PATCH\)/);
  assert.ok(
    proxyConf.includes(
      'if ($uri ~* "^/+api/+admin/+plans/+[^/]+/*$") { set $billing_gate_hit "${billing_gate_hit}PATCHHIT"; }'
    ),
    'Proxy config missing PATCHHIT rule for PATCH /api/admin/plans/:planId'
  );
  assert.match(proxyConf, /if \(\$billing_block = "1:PATCH:PATCHHIT"\)/);

  for (const rule of manifest.rules) {
    assert.ok(
      runbook.includes(`- \`${rule.method} ${rule.path}\``),
      `Runbook missing bullet for ${rule.method} ${rule.path}`
    );
    const patternBody = rule.path
      .replace(/^\//, '')
      .replace(/\//g, '/+')
      .replace(/:[^/]+/g, '[^/]+');
    assert.ok(
      proxyConf.includes(`^/+${patternBody}/*$`),
      `Proxy config missing anchored regex ^/+${patternBody}/*$ for ${rule.method} ${rule.path}`
    );
  }
});
