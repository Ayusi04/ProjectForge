import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  isAccessTokenRevoked,
  revokeAccessToken,
  setRevokedTokenRepoForTests,
  type RevokedTokenRepository,
} from '../middleware/authMiddleware.ts';
import {
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getSessionEntryForUser,
  saveSessionToken,
  setOAuthPersistenceAdapterForTests,
  type OAuthPersistenceAdapter,
} from '../oauthHelpers.ts';
import {
  adjustCreditsByAdmin,
  getAdminAnalyticsOverview,
  updatePlanLimitsByAdmin,
  updateUserAdminRole,
} from '../services/adminService.ts';
import { getUserBillingOverview } from '../services/billingService.ts';
import {
  createInMemoryAtomicBillingMethods,
  ensureUserBillingAccount,
  getDefaultPlans,
  isValidUuid,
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
import { consumeCredits, getUserCreditBalance } from '../services/creditService.ts';
import { handleStripeWebhook } from '../services/paymentService.ts';
import {
  consumeDestructiveChallenge,
  issueDestructiveChallenge,
  setDestructiveChallengeRepoForTests,
  type DestructiveChallengeEntry,
  type DestructiveChallengeRepository,
} from '../services/securityMiddleware.ts';
import {
  activatePaidOrVerifiedSubscription,
  cancelUserSubscription,
} from '../services/subscriptionService.ts';
import { assertCanCreateProject, recordAiUsage } from '../services/usageService.ts';
import {
  createWorkspaceService,
  type DbAiHistoryRow,
  type DbProjectFileRow,
  type DbProjectRow,
  type DbProjectSettingsRow,
  type DbProjectVersionRow,
  type DbUserProfileRow,
  type WorkspaceDbAdapter,
} from '../services/workspaceService.ts';

function createMockBillingRepo(): BillingRepository {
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

  return {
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
      const p = payments.find((item) => item.id === id);
      if (!p) throw Object.assign(new Error('Payment not found'), { status: 404 });
      Object.assign(p, patch);
      return { ...p };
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
      if (invoices.some((i) => i.invoiceNumber === invoice.invoiceNumber)) {
        throw Object.assign(new Error('duplicate invoice number'), { code: '23505' });
      }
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
    ...createInMemoryAtomicBillingMethods({
      getUsageRecords: () => usageRecords,
      getCreditBalance: (userId) => creditBalances.get(userId) ?? null,
      setCreditBalance: (record) => {
        creditBalances.set(record.userId, record);
      },
      getCreditTransactions: () => creditTransactions,
      getReservations: () => aiCreditReservations,
    }),
  };
}

test('1. SQL migrations include all transaction wrappers, missing columns, safe triggers, deduplication, and security tables', () => {
  const billingSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261214_billing_schema.sql'),
    'utf8'
  );
  const coreSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261215_core_platform_schema.sql'),
    'utf8'
  );

  // Billing migration checks
  assert.match(billingSql, /^[\s\S]*\bBEGIN;/);
  assert.match(billingSql, /\bCOMMIT;\s*$/);
  assert.ok(billingSql.includes('ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS user_email'));
  assert.ok(billingSql.includes('ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS plan_name'));
  assert.ok(billingSql.includes('CREATE POLICY "billing_events_deny_client"'));
  assert.ok(billingSql.includes('INSERT INTO public.subscription_plans'));
  assert.ok(billingSql.includes('ON CONFLICT (id) DO NOTHING'));
  assert.ok(!/\bDROP\s+TABLE\b/i.test(billingSql));

  // Core platform migration checks
  assert.match(coreSql, /^[\s\S]*\bBEGIN;/);
  assert.match(coreSql, /\bCOMMIT;\s*$/);
  assert.ok(coreSql.includes("current_setting('request.jwt.claims', true)"));
  assert.ok(!/DROP\s+TRIGGER\s+IF\s+EXISTS\s+on_auth_user_created\s+ON\s+auth\.users/i.test(coreSql));
  assert.ok(coreSql.includes('on_auth_user_created_pf'));
  assert.ok(coreSql.includes('INSERT INTO public.user_profiles'));
  assert.ok(coreSql.includes('idx_project_settings_user_global_unique'));
  assert.ok(coreSql.includes('WHERE project_id IS NULL'));
  assert.ok(coreSql.includes('ADD COLUMN IF NOT EXISTS session_id_hash TEXT'));
  assert.ok(coreSql.includes('u.email_confirmed_at IS NOT NULL'));
  assert.ok(coreSql.includes('GRANT EXECUTE ON FUNCTION public.pf_link_legacy_billing_records(UUID, TEXT) TO service_role'));
  assert.ok(coreSql.includes('CREATE TABLE IF NOT EXISTS public.revoked_access_tokens'));
  assert.ok(coreSql.includes('CREATE TABLE IF NOT EXISTS public.destructive_challenges'));
  assert.ok(coreSql.includes('CREATE POLICY "revoked_access_tokens_deny_client"'));
  assert.ok(coreSql.includes('CREATE POLICY "destructive_challenges_deny_client"'));
});

test('2. syncProjectMessages assigns valid UUIDs to mixed/legacy IDs and preserves message order', async () => {
  let capturedRows: Parameters<WorkspaceDbAdapter['replaceProjectMessages']>[2] = [];
  const projectId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const existingUuid = crypto.randomUUID();

  const mockDb: WorkspaceDbAdapter = {
    async getProfile() {
      return null;
    },
    async ensureProfile({ userId: uid, email, displayName }) {
      const now = new Date().toISOString();
      return {
        id: uid,
        email,
        display_name: displayName,
        role_title: 'Builder',
        organization: null,
        avatar_url: null,
        app_role: 'user',
        plan_tier: 'FREE',
        legacy_user_key: null,
        ui_preferences: {},
        created_at: now,
        updated_at: now,
      };
    },
    async updateProfile() {
      throw new Error('unused');
    },
    async listProjectsByUser() {
      return [];
    },
    async getProjectById(pid): Promise<DbProjectRow | null> {
      if (pid !== projectId) return null;
      const now = new Date().toISOString();
      return {
        id: projectId,
        user_id: userId,
        name: 'App',
        slug: 'app',
        description: '',
        framework: 'React + Vite',
        status: 'Draft',
        preview_variant: 'custom',
        preview_url: '',
        branch: 'main',
        repo_name: null,
        folders: [],
        created_at: now,
        updated_at: now,
      };
    },
    async createProject() {
      throw new Error('unused');
    },
    async updateProject() {
      throw new Error('unused');
    },
    async deleteProject() {},
    async listFilesByUser() {
      return [] as DbProjectFileRow[];
    },
    async listFilesByProject() {
      return [];
    },
    async upsertFiles() {
      return [];
    },
    async renameFile() {
      return null;
    },
    async deleteFile() {
      return false;
    },
    async deleteFilesByPaths() {},
    async listVersionsByUser() {
      return [] as DbProjectVersionRow[];
    },
    async listVersionsByProject() {
      return [];
    },
    async getVersionById() {
      return null;
    },
    async createVersion() {
      throw new Error('unused');
    },
    async listSettingsByUser() {
      return [] as DbProjectSettingsRow[];
    },
    async getSettingsForProject() {
      return null;
    },
    async upsertSettings() {
      throw new Error('unused');
    },
    async listMessagesByUser() {
      return [];
    },
    async listMessagesByProject() {
      return [];
    },
    async replaceProjectMessages(pid, uid, msgs): Promise<DbAiHistoryRow[]> {
      capturedRows = msgs;
      const now = Date.now();
      return msgs.map((m, idx) => ({
        id: m.id!,
        project_id: pid,
        user_id: uid,
        role: m.role,
        content: m.content,
        provider_id: m.provider_id ?? null,
        model_id: m.model_id ?? null,
        changed_files: m.changed_files ?? [],
        pending_changes: m.pending_changes ?? null,
        attachments: m.attachments ?? [],
        tokens_input: m.tokens_input ?? 0,
        tokens_output: m.tokens_output ?? 0,
        credits_used: m.credits_used ?? 0,
        status: m.status,
        error_message: m.error_message ?? null,
        error_code: m.error_code ?? null,
        created_at: m.created_at ?? new Date(now + idx).toISOString(),
      }));
    },
    async logActivity() {},
  };

  const svc = createWorkspaceService(mockDb);
  const result = await svc.syncProjectMessages(projectId, userId, [
    {
      id: existingUuid,
      role: 'user',
      content: 'First prompt with existing UUID',
      timestamp: '2026-12-15T01:00:00.000Z',
    },
    {
      id: 'msg_1734000001_legacy',
      role: 'assistant',
      content: 'Second reply with legacy non-UUID id',
    },
    {
      id: existingUuid, // duplicate UUID collision must get fresh UUID
      role: 'user',
      content: 'Third follow-up with colliding UUID',
    },
  ]);

  assert.strictEqual(capturedRows.length, 3);
  assert.strictEqual(capturedRows[0].id, existingUuid);
  assert.ok(isValidUuid(capturedRows[1].id!), 'Legacy msg_* ID must be replaced with valid UUID');
  assert.ok(isValidUuid(capturedRows[2].id!), 'Colliding ID must get a fresh valid UUID');
  assert.notStrictEqual(capturedRows[2].id, existingUuid);
  assert.strictEqual(result[0].content, 'First prompt with existing UUID');
  assert.strictEqual(result[1].content, 'Second reply with legacy non-UUID id');
  assert.strictEqual(result[2].content, 'Third follow-up with colliding UUID');
  assert.ok(capturedRows[0].created_at! < capturedRows[1].created_at!);
  assert.ok(capturedRows[1].created_at! < capturedRows[2].created_at!);
});

test('3. Billing services persist accounts, credits, quotas, Stripe webhooks, refunds & admin mutations via BillingRepository', async () => {
  const repo = createMockBillingRepo();
  setBillingRepositoryForTests(repo);
  const prevStripeWebhook = process.env['STRIPE_WEBHOOK_SECRET'];
  process.env['STRIPE_WEBHOOK_SECRET'] = 'whsec_test_billing_repo_secret';

  try {
    const userId = crypto.randomUUID();
    const adminId = crypto.randomUUID();

    await ensureUserBillingAccount({
      userId,
      email: 'builder@projectforge.test',
      displayName: 'Builder One',
      emailConfirmed: true,
    });
    await ensureUserBillingAccount({
      userId: adminId,
      email: 'admin@projectforge.test',
      displayName: 'Admin One',
      emailConfirmed: true,
      resolvedRole: 'admin',
    });

    const initialCredits = await getUserCreditBalance(userId);
    assert.strictEqual(initialCredits.balance, 100);

    // Record AI usage & consume credits atomically
    const aiMeter = await recordAiUsage({
      userId,
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      inputChars: 800,
      outputChars: 2400,
    });
    assert.ok(aiMeter.creditsDeducted > 0);
    const afterAi = await getUserCreditBalance(userId);
    assert.strictEqual(afterAi.balance, 100 - aiMeter.creditsDeducted);

    // Prevent over-consumption
    await assert.rejects(
      () =>
        consumeCredits({
          userId,
          amount: 99999,
          kind: 'ai_usage',
          referenceId: 'test',
          description: 'Overflow attempt',
        }),
      (err: Error & { status?: number; code?: string }) =>
        err.status === 402 && err.code === 'INSUFFICIENT_CREDITS'
    );

    // Enforce project limit on Free tier
    await assertCanCreateProject(userId, 2);
    await assert.rejects(
      () => assertCanCreateProject(userId, 3),
      (err: Error & { status?: number; code?: string }) =>
        err.status === 403 && err.code === 'PROJECT_LIMIT_EXCEEDED'
    );

    // Simulate Stripe checkout payment record + signed webhook fulfillment
    const paymentId = crypto.randomUUID();
    const sessionId = `cs_test_${crypto.randomUUID()}`;
    await repo.insertPayment({
      id: paymentId,
      userId,
      userEmail: 'builder@projectforge.test',
      subscriptionId: null,
      planId: 'pro',
      billingCycle: 'monthly',
      provider: 'stripe',
      providerOrderOrSessionId: sessionId,
      providerPaymentId: null,
      amountCents: 4900,
      currency: 'USD',
      status: 'created',
      failureReason: null,
      refundedAmountCents: 0,
      refundedAt: null,
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });

    const webhookPayload = JSON.stringify({
      id: `evt_stripe_${crypto.randomUUID()}`,
      type: 'checkout.session.completed',
      data: { object: { id: sessionId, payment_intent: 'pi_test_123' } },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac('sha256', process.env['STRIPE_WEBHOOK_SECRET']!)
      .update(`${ts}.${webhookPayload}`)
      .digest('hex');

    const hookResult = await handleStripeWebhook(
      Buffer.from(webhookPayload, 'utf8'),
      `t=${ts},v1=${sig}`
    );
    assert.strictEqual(hookResult.ok, true);
    assert.strictEqual(hookResult.idempotent, false);

    // Replay same webhook must be idempotent
    const replayHook = await handleStripeWebhook(
      Buffer.from(webhookPayload, 'utf8'),
      `t=${ts},v1=${sig}`
    );
    assert.strictEqual(replayHook.idempotent, true);

    const overview = await getUserBillingOverview(userId, 'builder@projectforge.test');
    assert.strictEqual(overview.subscription.planId, 'pro');
    assert.ok(isValidUuid(overview.subscription.id));
    assert.strictEqual(overview.invoices.length, 1);
    assert.ok(isValidUuid(overview.invoices[0].id));
    assert.strictEqual(overview.invoices[0].planName, 'Pro');
    assert.strictEqual(overview.credits.balance, 6000);

    // Cancel at period end + admin adjustments persist
    const canceled = await cancelUserSubscription({
      userId,
      userEmail: 'builder@projectforge.test',
      immediate: false,
    });
    assert.strictEqual(canceled.cancelAtPeriodEnd, true);

    await adjustCreditsByAdmin({
      targetUserId: userId,
      delta: 250,
      reason: 'Support grant',
      actorEmail: 'admin@projectforge.test',
    });
    assert.strictEqual((await getUserCreditBalance(userId)).balance, 6250);

    await updateUserAdminRole({
      targetUserId: userId,
      nextRole: 'admin',
      actorUserId: adminId,
      actorEmail: 'admin@projectforge.test',
    });
    assert.strictEqual((await repo.getAdminRole(userId))?.role, 'admin');

    const updatedPlan = await updatePlanLimitsByAdmin('starter', { monthlyAiCredits: 2200 });
    assert.strictEqual(updatedPlan.monthlyAiCredits, 2200);

    const adminOverview = await getAdminAnalyticsOverview();
    assert.strictEqual(adminOverview.totalUsers, 2);
    assert.strictEqual(adminOverview.totalCollectedCents, 4900);

    // Verify activatePaidOrVerifiedSubscription supersedes previous active sub
    await activatePaidOrVerifiedSubscription({
      userId,
      userEmail: 'builder@projectforge.test',
      planId: 'enterprise',
      billingCycle: 'yearly',
      provider: 'internal',
    });
    const finalOverview = await getUserBillingOverview(userId, 'builder@projectforge.test');
    assert.strictEqual(finalOverview.subscription.planId, 'enterprise');
  } finally {
    setBillingRepositoryForTests(null);
    if (prevStripeWebhook === undefined) delete process.env['STRIPE_WEBHOOK_SECRET'];
    else process.env['STRIPE_WEBHOOK_SECRET'] = prevStripeWebhook;
  }
});

test('4. Persistent OAuth state, encrypted GitHub session, destructive challenges, and revoked tokens survive cross-instance checks', async () => {
  const prevEncKey = process.env['ENCRYPTION_SECRET'];
  const prevSvcKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  process.env['ENCRYPTION_SECRET'] = crypto.randomBytes(32).toString('hex');
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = 'sb_service_role_shared_test_key_123456';

  const oauthStateRows = new Map<
    string,
    { userId: string; nonceHash: string; expiresAtIso: string; consumedAtIso: string | null }
  >();
  const githubSessionRows = new Map<
    string,
    { userId: string; githubLogin: string; avatarUrl: string | null; encryptedAccessToken: string }
  >();

  const mockOAuthAdapter: OAuthPersistenceAdapter = {
    async insertOAuthState({ state, userId, nonceHash, expiresAtIso }) {
      oauthStateRows.set(state, { userId, nonceHash, expiresAtIso, consumedAtIso: null });
    },
    async consumeOAuthStateRow(state, nowIso) {
      const row = oauthStateRows.get(state);
      if (!row || row.consumedAtIso !== null || row.expiresAtIso <= nowIso) return null;
      row.consumedAtIso = nowIso;
      return { userId: row.userId, nonceHash: row.nonceHash, expiresAt: row.expiresAtIso };
    },
    async upsertGitHubSession({ sessionIdHash, accessToken, user, ownerUserId }) {
      const { encryptSecret } = await import('../services/cryptoService.ts');
      const encryptedAccessToken = encryptSecret(accessToken, `github_token:${ownerUserId}`);
      githubSessionRows.set(sessionIdHash, {
        userId: ownerUserId,
        githubLogin: user.login,
        avatarUrl: user.avatarUrl || null,
        encryptedAccessToken,
      });
    },
    async findGitHubSessionByHash(sessionIdHash) {
      return githubSessionRows.get(sessionIdHash) ?? null;
    },
    async clearGitHubSessionByHash(sessionIdHash) {
      githubSessionRows.delete(sessionIdHash);
    },
    async clearGitHubSessionsForUser(ownerUserId) {
      for (const [k, v] of githubSessionRows.entries()) {
        if (v.userId === ownerUserId) githubSessionRows.delete(k);
      }
    },
  };

  const challengeRows = new Map<string, DestructiveChallengeEntry>();
  const mockChallengeRepo: DestructiveChallengeRepository = {
    async insertChallenge({ nonce, userId, action, targetHash, expiresAtIso }) {
      challengeRows.set(nonce, {
        nonce,
        userId,
        action,
        targetHash,
        expiresAtIso,
        consumedAtIso: null,
      });
    },
    async findChallenge(nonce) {
      return challengeRows.get(nonce) ?? null;
    },
    async consumeChallengeAtomic(nonce, userId, nowIso) {
      const row = challengeRows.get(nonce);
      if (!row || row.userId !== userId || row.consumedAtIso !== null) return null;
      row.consumedAtIso = nowIso;
      return { ...row };
    },
  };

  const revokedRows = new Map<string, string>();
  const mockRevokedRepo: RevokedTokenRepository = {
    async upsertRevokedToken({ tokenHash, expiresAtIso }) {
      revokedRows.set(tokenHash, expiresAtIso);
    },
    async findValidRevokedToken(tokenHash, nowIso) {
      const exp = revokedRows.get(tokenHash);
      return exp && exp > nowIso ? { expiresAtIso: exp } : null;
    },
  };

  setOAuthPersistenceAdapterForTests(mockOAuthAdapter);
  setDestructiveChallengeRepoForTests(mockChallengeRepo);
  setRevokedTokenRepoForTests(mockRevokedRepo);

  try {
    const userA = crypto.randomUUID();
    const userB = crypto.randomUUID();

    // OAuth state single-use persistence
    const { state, nonce } = await createOAuthState(userA);
    assert.ok(oauthStateRows.has(state));
    const wrongNonce = await consumeOAuthState(state, 'wrong_nonce');
    assert.strictEqual(wrongNonce.valid, false);
    // Once failed consume ran, single-use state was marked consumed so replay fails too
    const replayAfterFail = await consumeOAuthState(state, nonce);
    assert.strictEqual(replayAfterFail.valid, false);

    const fresh = await createOAuthState(userA);
    const validState = await consumeOAuthState(fresh.state, fresh.nonce);
    assert.deepStrictEqual(validState, { valid: true, ownerUserId: userA });
    const replayState = await consumeOAuthState(fresh.state, fresh.nonce);
    assert.strictEqual(replayState.valid, false);

    // Encrypted GitHub session token
    const sessionId = 'gh_sid_persisted_test';
    await saveSessionToken(
      sessionId,
      'gho_persisted_secret_123',
      {
        login: 'octocat',
        name: 'Octo Cat',
        avatarUrl: 'https://avatars.githubusercontent.com/u/1',
        htmlUrl: 'https://github.com/octocat',
      },
      userA
    );
    const storedSession = Array.from(githubSessionRows.values())[0];
    assert.ok(storedSession.encryptedAccessToken.startsWith('enc:v1:'));

    const crossUserCheck = await getSessionEntryForUser(sessionId, userB);
    assert.strictEqual(crossUserCheck.forbidden, true);
    assert.strictEqual(crossUserCheck.entry, null);

    const ownerCheck = await getSessionEntryForUser(sessionId, userA);
    assert.strictEqual(ownerCheck.forbidden, false);
    assert.strictEqual(ownerCheck.entry?.accessToken, 'gho_persisted_secret_123');

    await deleteSessionToken(sessionId);
    assert.strictEqual((await getSessionEntryForUser(sessionId, userA)).entry, null);

    // Persistent destructive challenge (cross-user blocked without consuming, then owner succeeds once)
    const challenge = await issueDestructiveChallenge({
      userId: userA,
      action: 'tables.drop',
      target: 'public.logs',
    });
    const crossChallenge = await consumeDestructiveChallenge({
      challengeToken: challenge.challengeToken,
      userId: userB,
      action: 'tables.drop',
      target: 'public.logs',
    });
    assert.strictEqual(crossChallenge.ok, false);
    if (!crossChallenge.ok) {
      assert.ok(crossChallenge.reason.includes('different user'));
    }

    const validChallenge = await consumeDestructiveChallenge({
      challengeToken: challenge.challengeToken,
      userId: userA,
      action: 'tables.drop',
      target: 'public.logs',
    });
    assert.strictEqual(validChallenge.ok, true);

    const replayChallenge = await consumeDestructiveChallenge({
      challengeToken: challenge.challengeToken,
      userId: userA,
      action: 'tables.drop',
      target: 'public.logs',
    });
    assert.strictEqual(replayChallenge.ok, false);

    // Persistent JWT revocation survives clearing L1 memory cache (new serverless instance simulation)
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.sig_remediation_check';
    await revokeAccessToken(token, Math.floor(Date.now() / 1000) + 3600, userA);
    const g = globalThis as typeof globalThis & { __pfRevokedTokens?: Map<string, number> };
    g.__pfRevokedTokens?.clear();

    assert.strictEqual(await isAccessTokenRevoked(token), true);
    assert.strictEqual(await isAccessTokenRevoked('unrevoked.jwt.token'), false);
  } finally {
    setOAuthPersistenceAdapterForTests(null);
    setDestructiveChallengeRepoForTests(null);
    setRevokedTokenRepoForTests(null);
    if (prevEncKey === undefined) delete process.env['ENCRYPTION_SECRET'];
    else process.env['ENCRYPTION_SECRET'] = prevEncKey;
    if (prevSvcKey === undefined) delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
    else process.env['SUPABASE_SERVICE_ROLE_KEY'] = prevSvcKey;
  }
});
