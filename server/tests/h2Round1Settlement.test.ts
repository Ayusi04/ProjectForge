import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import type { GoogleGenAI } from '@google/genai';
import { createApp } from '../../server.ts';
import {
  prepareAICodingRequest,
  streamAICodingResponse,
  type GeminiInteractionsClient,
} from '../aiProviders.ts';
import {
  createInMemoryAtomicBillingMethods,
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
import {
  AiSchemaGenerationParseError,
  generateAiDatabaseSchema,
} from '../services/migrationService.ts';
import { reconcilePendingAiSettlements } from '../services/usageService.ts';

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

async function seedUser(
  repo: BillingRepository,
  userId: string,
  planId: 'free' | 'starter' | 'pro',
  credits: number,
  role: 'user' | 'admin' = 'user'
) {
  const now = new Date().toISOString();
  await repo.upsertAdminRole({
    userId,
    email: `${userId}@example.com`,
    displayName: userId,
    role,
    grantedBy: null,
    createdAt: now,
    updatedAt: now,
  });
  await repo.insertSubscription({
    id: `sub_${userId}`,
    userId,
    userEmail: `${userId}@example.com`,
    planId,
    billingCycle: 'monthly',
    status: 'active',
    provider: 'internal',
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: new Date(Date.now() + 86_400_000).toISOString(),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: now,
    updatedAt: now,
  });
  await repo.upsertCreditBalance({
    userId,
    balance: credits,
    monthlyAllowance: Math.max(100, credits),
    periodKey: getCurrentPeriodKey(),
    updatedAt: now,
  });
}

function sseStreamFromChunks(chunks: string[], errorAfterChunks?: Error): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(encoder.encode(chunks[index]));
        index += 1;
        return;
      }
      if (errorAfterChunks) {
        controller.error(errorAfterChunks);
      } else {
        controller.close();
      }
    },
  });
}

function parseSseEvents(raw: string): Array<{ event: string; data: Record<string, unknown> }> {
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  for (const block of raw.split('\n\n')) {
    const lines = block.trim().split('\n');
    let event = '';
    let dataRaw = '';
    for (const line of lines) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
    }
    if (event && dataRaw) {
      events.push({ event, data: JSON.parse(dataRaw) as Record<string, unknown> });
    }
  }
  return events;
}

async function startTestApp(options: Parameters<typeof createApp>[0]) {
  const app = createApp(options);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('1. C-1 fallback accounting: streamAICodingResponse and /api/ai/chat account full built inputChars on omitted metadata and mid-stream errors', async () => {
  const ctx = createFreshTestBillingRepo();
  setBillingRepositoryForTests(ctx.repo);
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-gemini-key-for-c1-123456';

  const bigFileContent = 'export const fn = () => "' + 'A'.repeat(7900) + '";';
  const bigHistoryUser = 'H'.repeat(2500);
  const bigHistoryAssistant = 'R'.repeat(2500);
  const attachmentContent = 'S'.repeat(3000);
  const promptText = 'Fix bug';

  const prepared = prepareAICodingRequest({
    modelId: 'gemini-4-hydrogen',
    prompt: promptText,
    mode: 'edit',
    projectName: 'C1Demo',
    framework: 'React + Vite',
    activeFilePath: 'src/App.tsx',
    files: [{ path: 'src/App.tsx', language: 'tsx', content: bigFileContent }],
    history: [
      { role: 'user', content: bigHistoryUser },
      { role: 'assistant', content: bigHistoryAssistant },
    ],
    attachments: [{ name: 'spec.md', kind: 'spec', content: attachmentContent }],
  });

  // 1a. Provider omits usageMetadata completely -> fallback uses built inputChars (~19k chars), not promptText.length (7)
  const omittedUsageClient = {
    interactions: {
      async create() {
        async function* gen() {
          yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'OK' } };
          yield { event_type: 'interaction.completed', interaction: { id: 'int_1', status: 'completed' } };
        }
        return gen();
      },
    },
  } as unknown as GeminiInteractionsClient;

  const directResult = await streamAICodingResponse({
    modelId: 'gemini-4-hydrogen',
    prompt: promptText,
    mode: 'edit',
    projectName: 'C1Demo',
    framework: 'React + Vite',
    activeFilePath: 'src/App.tsx',
    files: [{ path: 'src/App.tsx', language: 'tsx', content: bigFileContent }],
    history: [
      { role: 'user', content: bigHistoryUser },
      { role: 'assistant', content: bigHistoryAssistant },
    ],
    attachments: [{ name: 'spec.md', kind: 'spec', content: attachmentContent }],
    signal: new AbortController().signal,
    onTextChunk: () => {},
    geminiClientOverride: omittedUsageClient,
  });

  assert.equal(directResult.inputChars, prepared.inputChars);
  assert.ok(directResult.inputChars > 15_000);
  assert.equal(directResult.usage.source, 'estimated');
  assert.equal(directResult.usage.inputTokens, Math.ceil(prepared.inputChars / 4));

  await seedUser(ctx.repo, 'user_c1', 'starter', 100);
  const srv = await startTestApp({
    verifyToken: async () => ({
      userId: 'user_c1',
      email: 'user_c1@example.com',
      emailConfirmed: true,
      role: 'user',
    }),
    resolveUserRole: async () => 'user',
    geminiClientOverride: omittedUsageClient,
  });

  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'c1-omitted-meta-1',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'edit',
        projectName: 'C1Demo',
        framework: 'React + Vite',
        prompt: promptText,
        activeFilePath: 'src/App.tsx',
        files: [{ path: 'src/App.tsx', language: 'tsx', content: bigFileContent }],
        history: [
          { role: 'user', content: bigHistoryUser },
          { role: 'assistant', content: bigHistoryAssistant },
        ],
        attachments: [{ name: 'spec.md', kind: 'spec', content: attachmentContent }],
      }),
    });

    assert.equal(res.status, 200);
    const sse = parseSseEvents(await res.text());
    const done = sse.find((e) => e.event === 'done');
    assert.ok(done);
    const usage = done.data.usage as Record<string, unknown>;
    const expectedCredits = Math.min(20, Math.ceil(Math.ceil((prepared.inputChars + 2) / 4) / 500));
    assert.equal(usage.source, 'estimated');
    assert.equal(usage.inputTokens, Math.ceil(prepared.inputChars / 4));
    assert.ok(expectedCredits >= 7, `expected >=7 credits, got ${expectedCredits}`);
    assert.equal(usage.creditsUsed, expectedCredits);
    assert.equal((await ctx.repo.getCreditBalance('user_c1'))?.balance, 100 - expectedCredits);
  } finally {
    await srv.close();
  }

  // 1b. Provider throws mid-stream after yielding partial text -> catch path uses precomputed built inputChars
  const midStreamFailClient = {
    interactions: {
      async create() {
        async function* gen() {
          yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'Partial chunk output' } };
          throw Object.assign(new Error('Upstream reset'), { status: 503 });
        }
        return gen();
      },
    },
  } as unknown as GeminiInteractionsClient;

  const srvErr = await startTestApp({
    verifyToken: async () => ({
      userId: 'user_c1',
      email: 'user_c1@example.com',
      emailConfirmed: true,
      role: 'user',
    }),
    resolveUserRole: async () => 'user',
    geminiClientOverride: midStreamFailClient,
  });

  try {
    const balanceBeforeErr = (await ctx.repo.getCreditBalance('user_c1'))!.balance;
    const res = await fetch(`${srvErr.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'c1-midstream-err-1',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'edit',
        projectName: 'C1Demo',
        framework: 'React + Vite',
        prompt: promptText,
        activeFilePath: 'src/App.tsx',
        files: [{ path: 'src/App.tsx', language: 'tsx', content: bigFileContent }],
        history: [
          { role: 'user', content: bigHistoryUser },
          { role: 'assistant', content: bigHistoryAssistant },
        ],
        attachments: [{ name: 'spec.md', kind: 'spec', content: attachmentContent }],
      }),
    });

    assert.equal(res.status, 200);
    const sse = parseSseEvents(await res.text());
    assert.ok(sse.some((e) => e.event === 'error'));
    const savedRes = ctx.aiCreditReservations.find((r) => r.status === 'settled' && r.tokensOutput === 5);
    assert.ok(savedRes, 'Expected partial error settlement record');
    assert.equal(savedRes.tokensInput, Math.ceil(prepared.inputChars / 4));
    assert.ok((savedRes.settledCredits ?? 0) >= 7, 'Must never refund down to 1 credit based on promptTrimmed.length');
    assert.equal((await ctx.repo.getCreditBalance('user_c1'))!.balance, balanceBeforeErr - (savedRes.settledCredits ?? 0));
  } finally {
    await srvErr.close();
    setBillingRepositoryForTests(null);
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

test('2. Anthropic partial-stream ignores placeholder output_tokens=1, preserves cache input tokens without double-counting, and settles estimated output', async () => {
  const ctx = createFreshTestBillingRepo();
  setBillingRepositoryForTests(ctx.repo);
  const prevAnthropicKey = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test-key-h2-round1';

  const outputText = 'X'.repeat(1200); // 1200 chars -> 300 estimated output tokens
  const interruptedChunks = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":210,"cache_creation_input_tokens":50,"cache_read_input_tokens":100,"output_tokens":1}}}\n\n',
    `data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"${outputText.slice(0, 600)}"}}\n\n`,
    `data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"${outputText.slice(600)}"}}\n\n`,
    // Stream closes cleanly or aborts BEFORE message_delta arrives
  ];

  const directOutcome = await streamAICodingResponse({
    modelId: 'claude-sonnet-4-20250514',
    prompt: 'Refactor App.tsx',
    mode: 'ask',
    projectName: 'AnthropicPartial',
    framework: 'React + Vite',
    files: [],
    history: [],
    signal: new AbortController().signal,
    onTextChunk: () => {},
    fetchOverride: (async () =>
      new Response(sseStreamFromChunks(interruptedChunks), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })) as typeof fetch,
  });

  // Reliable input = 210 + 50 + 100 = 360 (cache_read is separate, not double-counted);
  // Output = ceil(1200 / 4) = 300 (never placeholder 1)
  assert.equal(directOutcome.providerInputTokens, 360);
  assert.deepEqual(directOutcome.usage, {
    inputTokens: 360,
    outputTokens: 300,
    totalTokens: 660,
    cachedTokens: 100,
    source: 'estimated',
  });

  await seedUser(ctx.repo, 'user_anth', 'pro', 50);
  const srv = await startTestApp({
    verifyToken: async () => ({
      userId: 'user_anth',
      email: 'user_anth@example.com',
      emailConfirmed: true,
      role: 'user',
    }),
    resolveUserRole: async () => 'user',
    fetchOverride: (async () =>
      new Response(sseStreamFromChunks(interruptedChunks), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })) as typeof fetch,
  });

  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'anth-partial-1',
      },
      body: JSON.stringify({
        modelId: 'claude-sonnet-4-20250514',
        mode: 'ask',
        prompt: 'Refactor App.tsx',
      }),
    });

    assert.equal(res.status, 200);
    const sse = parseSseEvents(await res.text());
    const done = sse.find((e) => e.event === 'done');
    assert.ok(done);
    const usage = done.data.usage as Record<string, unknown>;
    assert.equal(usage.source, 'estimated');
    assert.equal(usage.inputTokens, 360);
    assert.equal(usage.outputTokens, 300);
    assert.equal(usage.totalTokens, 660);
    // ceil(660 / 500) = 2 credits (vs placeholder output_tokens=1 which would undercharge if small input)
    assert.equal(usage.creditsUsed, 2);
  } finally {
    await srv.close();
    setBillingRepositoryForTests(null);
    if (prevAnthropicKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevAnthropicKey;
  }
});

test('3. Database AI JSON truncation/malformed JSON settles consumed tokens with 502, valid JSON succeeds, pre-output errors release, and AbortSignal propagates', async () => {
  const ctx = createFreshTestBillingRepo();
  setBillingRepositoryForTests(ctx.repo);
  await seedUser(ctx.repo, 'admin_db', 'pro', 100, 'admin');

  let lastConfig: Record<string, unknown> | undefined;
  let scenario: 'valid' | 'truncated' | 'malformed' | 'provider_throw' = 'truncated';

  const geminiModelsOverride = {
    models: {
      async generateContent(req: { config?: Record<string, unknown> }) {
        lastConfig = req.config;
        if (scenario === 'provider_throw') {
          throw Object.assign(new Error('Service unavailable'), { status: 503 });
        }
        if (scenario === 'truncated') {
          return {
            text: '{"migrationName":"trunc_mig","explanation":"partial output","sqlMigration":"CREATE TABLE IF NOT EXISTS public.items(',
            candidates: [{ finishReason: 'MAX_TOKENS' }],
            usageMetadata: {
              promptTokenCount: 400,
              candidatesTokenCount: 600,
              totalTokenCount: 1000,
            },
          };
        }
        if (scenario === 'malformed') {
          return {
            text: '<<<not valid json>>>',
            candidates: [{ finishReason: 'STOP' }],
            usageMetadata: {
              promptTokenCount: 300,
              candidatesTokenCount: 250,
              totalTokenCount: 550,
            },
          };
        }
        return {
          text: JSON.stringify({
            migrationName: 'create_items',
            explanation: 'Creates items table.',
            sqlMigration: 'CREATE TABLE IF NOT EXISTS public.items (id uuid PRIMARY KEY);',
            tables: [],
          }),
          usageMetadata: {
            promptTokenCount: 250,
            candidatesTokenCount: 150,
            totalTokenCount: 400,
          },
        };
      },
    },
  } as unknown as Pick<GoogleGenAI, 'models'>;

  // Direct unit check on AiSchemaGenerationParseError & AbortSignal forwarding
  const abortCtrl = new AbortController();
  await assert.rejects(
    () =>
      generateAiDatabaseSchema({
        prompt: 'Create items table',
        targetSchema: 'public',
        scopeName: 'Main',
        existingTables: [],
        signal: abortCtrl.signal,
        geminiModelsOverride,
      }),
    (err: unknown) =>
      err instanceof AiSchemaGenerationParseError &&
      err.code === 'AI_SCHEMA_TRUNCATED_JSON' &&
      err.status === 502 &&
      err.truncated === true &&
      err.usage.totalTokens === 1000
  );
  assert.strictEqual(lastConfig?.abortSignal, abortCtrl.signal);

  const srv = await startTestApp({
    verifyToken: async () => ({
      userId: 'admin_db',
      email: 'admin_db@example.com',
      emailConfirmed: true,
      role: 'admin',
    }),
    resolveUserRole: async () => 'admin',
    geminiModelsOverride,
  });

  try {
    // 3a. Truncated JSON settles consumed 1000 tokens (2 credits) and returns 502
    scenario = 'truncated';
    const truncRes = await fetch(`${srv.baseUrl}/api/database/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'db-trunc-1',
      },
      body: JSON.stringify({ prompt: 'Create huge schema' }),
    });
    assert.equal(truncRes.status, 502);
    const truncBody = (await truncRes.json()) as Record<string, unknown>;
    assert.equal(truncBody.code, 'AI_SCHEMA_TRUNCATED_JSON');
    assert.equal(truncBody.truncated, true);
    assert.equal((truncBody.usage as Record<string, unknown>).creditsUsed, 2);
    assert.equal((await ctx.repo.getCreditBalance('admin_db'))?.balance, 98);
    assert.equal(ctx.aiCreditReservations[0].status, 'settled');

    // 3b. Malformed JSON settles consumed 550 tokens (2 credits) and returns 502
    scenario = 'malformed';
    const malRes = await fetch(`${srv.baseUrl}/api/database/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'db-mal-1',
      },
      body: JSON.stringify({ prompt: 'Create schema' }),
    });
    assert.equal(malRes.status, 502);
    const malBody = (await malRes.json()) as Record<string, unknown>;
    assert.equal(malBody.code, 'AI_SCHEMA_INVALID_JSON');
    assert.equal((malBody.usage as Record<string, unknown>).creditsUsed, 2);
    assert.equal((await ctx.repo.getCreditBalance('admin_db'))?.balance, 96);

    // 3c. Valid JSON succeeds and charges 1 credit
    scenario = 'valid';
    const okRes = await fetch(`${srv.baseUrl}/api/database/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'db-valid-1',
      },
      body: JSON.stringify({ prompt: 'Create items' }),
    });
    assert.equal(okRes.status, 200);
    assert.equal((await ctx.repo.getCreditBalance('admin_db'))?.balance, 95);

    // 3d. Provider throw before output still releases reservation with zero deduction
    scenario = 'provider_throw';
    const errRes = await fetch(`${srv.baseUrl}/api/database/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'db-throw-1',
      },
      body: JSON.stringify({ prompt: 'Create items' }),
    });
    assert.equal(errRes.status, 503);
    assert.equal((await ctx.repo.getCreditBalance('admin_db'))?.balance, 95);
    const releasedRec = ctx.aiCreditReservations.find((r) => r.releaseReason === 'db_ai_generate_error');
    assert.ok(releasedRec);
    assert.equal(releasedRec.status, 'released');
  } finally {
    await srv.close();
    setBillingRepositoryForTests(null);
  }
});

test('4. H-5 settlement failure preserves reservation in settlement_pending, blocks TTL reaping, supports idempotent retry & reconciliation, and keeps H-1 drain open', async () => {
  const ctx = createFreshTestBillingRepo();
  const baseSettle = ctx.repo.settleAiUsage.bind(ctx.repo);
  const baseMarkPending = ctx.repo.markAiReservationSettlementPending!.bind(ctx.repo);
  let failSettlement = true;
  let releaseCalledCount = 0;
  const origRelease = ctx.repo.releaseAiCreditReservation.bind(ctx.repo);

  let holdPendingSignal: (() => void) | null = null;
  let releasePendingPromise: (() => void) | null = null;

  ctx.repo.settleAiUsage = async (input) => {
    if (failSettlement) {
      throw new Error('Database RPC timeout with Bearer secret_should_redact');
    }
    return baseSettle(input);
  };
  ctx.repo.releaseAiCreditReservation = async (...args) => {
    releaseCalledCount += 1;
    return origRelease(...args);
  };
  ctx.repo.markAiReservationSettlementPending = async (input) => {
    if (holdPendingSignal) {
      holdPendingSignal();
      await new Promise<void>((resolve) => {
        releasePendingPromise = resolve;
      });
    }
    return baseMarkPending(input);
  };

  setBillingRepositoryForTests(ctx.repo);
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-gemini-key-h5-recovery-123';
  await seedUser(ctx.repo, 'user_h5', 'pro', 50, 'admin');

  let providerCalls = 0;
  const geminiClientOverride = {
    interactions: {
      async create() {
        providerCalls += 1;
        async function* gen() {
          yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'Full response text' } };
          yield {
            event_type: 'interaction.completed',
            interaction: {
              id: 'int_h5_1',
              status: 'completed',
              usage: {
                total_input_tokens: 900,
                total_output_tokens: 300,
                total_tokens: 1200, // 3 credits
              },
            },
          };
        }
        return gen();
      },
    },
  } as unknown as GeminiInteractionsClient;

  let srv = await startTestApp({
    verifyToken: async () => ({
      userId: 'user_h5',
      email: 'user_h5@example.com',
      emailConfirmed: true,
      role: 'admin',
    }),
    resolveUserRole: async () => 'admin',
    geminiClientOverride,
  });

  try {
    // Hold markAiReservationSettlementPending open to verify H-1 drain accounting stays > 0 until recovery completes
    const recoveryEntered = new Promise<void>((resolve) => {
      holdPendingSignal = resolve;
    });

    const chatPromise = fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'h5-chat-retry-key',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'ask',
        prompt: 'Explain architecture',
      }),
    });

    await recoveryEntered;
    const healthDuring = (await (await fetch(`${srv.baseUrl}/api/health`)).json()) as {
      inFlightBillingWrites: number;
      inFlightBillingOperations: number;
    };
    assert.ok(healthDuring.inFlightBillingWrites > 0, 'H-1 drain count must stay > 0 during settlement recovery');
    assert.ok(healthDuring.inFlightBillingOperations > 0);

    holdPendingSignal = null;
    releasePendingPromise!();

    const chatRes = await chatPromise;
    assert.equal(chatRes.status, 200);
    const sse = parseSseEvents(await chatRes.text());
    assert.equal(sse.some((e) => e.event === 'done'), false, 'Must NOT emit ok:true done when settlement fails');
    const errEv = sse.find((e) => e.event === 'error');
    assert.ok(errEv);
    assert.equal(errEv.data.code, 'BILLING_SETTLEMENT_PENDING');
    assert.equal(errEv.data.settlementPending, true);

    assert.equal(releaseCalledCount, 0, 'Must NEVER release reservation after settlement failure');
    assert.equal(ctx.aiCreditReservations.length, 1);
    const resRec = ctx.aiCreditReservations[0];
    assert.equal(resRec.status, 'settlement_pending');
    assert.equal(resRec.tokensInput, 900);
    assert.equal(resRec.tokensOutput, 300);
    assert.equal(resRec.totalTokens, 1200);
    assert.equal(resRec.usageSource, 'provider');
    assert.equal(resRec.settlementAttempts, 1);
    assert.ok(resRec.settlementError?.includes('[REDACTED]'));
    assert.equal(resRec.settlementError?.includes('secret_should_redact'), false);

    // Health counter returns to 0 after handler & recovery complete
    await new Promise((r) => setTimeout(r, 20));
    const healthAfter = (await (await fetch(`${srv.baseUrl}/api/health`)).json()) as {
      inFlightBillingWrites: number;
    };
    assert.equal(healthAfter.inFlightBillingWrites, 0);

    // Reaper must NOT expire/refund a 'settlement_pending' reservation even when expiresAt is in the past
    const balanceHeld = (await ctx.repo.getCreditBalance('user_h5'))!.balance;
    resRec.expiresAt = new Date(Date.now() - 60_000).toISOString();
    const reaped = await ctx.repo.reapExpiredAiReservations(50);
    assert.equal(reaped, 0);
    assert.equal(resRec.status, 'settlement_pending');
    assert.equal((await ctx.repo.getCreditBalance('user_h5'))!.balance, balanceHeld);

    // Retrying with same Idempotency-Key while settlement STILL fails returns 503 BILLING_SETTLEMENT_PENDING & skips provider
    const callsBeforeRetry = providerCalls;
    const retryWhileDown = await fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'h5-chat-retry-key',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'ask',
        prompt: 'Explain architecture',
      }),
    });
    assert.equal(retryWhileDown.status, 503);
    assert.equal(providerCalls, callsBeforeRetry);
    assert.equal(resRec.settlementAttempts, 2);

    // Once DB settlement recovers, idempotent retry settles cleanly (using original held reserve, wasLateSettlement=false)
    failSettlement = false;
    const retryRecovered = await fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'h5-chat-retry-key',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'ask',
        prompt: 'Explain architecture',
      }),
    });
    assert.equal(retryRecovered.status, 200);
    const recBody = (await retryRecovered.json()) as Record<string, unknown>;
    assert.equal(recBody.ok, true);
    assert.equal(recBody.idempotent, true);
    assert.equal(recBody.recovered, true);
    assert.equal(recBody.status, 'settled');
    assert.equal(providerCalls, callsBeforeRetry, 'Must not re-run AI provider during settlement recovery');
    assert.equal(resRec.status, 'settled');
    assert.equal(resRec.wasLateSettlement, false);
    assert.equal((await ctx.repo.getCreditBalance('user_h5'))!.balance, 50 - 3);
    assert.equal(ctx.creditTransactions.filter((t) => t.kind === 'ai_usage').length, 1);

    // Second retry after recovery stays idempotent without double charging
    const retrySettled = await fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'h5-chat-retry-key',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'ask',
        prompt: 'Explain architecture',
      }),
    });
    assert.equal(retrySettled.status, 200);
    assert.equal((await ctx.repo.getCreditBalance('user_h5'))!.balance, 50 - 3);
  } finally {
    await srv.close();
  }

  // Test batch reconcilePendingAiSettlements + DB AI generate settlement_pending recovery + H-1 quiesce gate
  const geminiModelsOverride = {
    models: {
      async generateContent() {
        return {
          text: '{"mig":"bad"',
          candidates: [{ finishReason: 'MAX_TOKENS' }],
          usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 400, totalTokenCount: 600 },
        };
      },
    },
  } as unknown as Pick<GoogleGenAI, 'models'>;

  srv = await startTestApp({
    verifyToken: async () => ({
      userId: 'user_h5',
      email: 'user_h5@example.com',
      emailConfirmed: true,
      role: 'admin',
    }),
    resolveUserRole: async () => 'admin',
    geminiModelsOverride,
  });

  const prevQuiesce = process.env.BILLING_WRITE_QUIESCE;
  try {
    failSettlement = true;
    const dbPendingRes = await fetch(`${srv.baseUrl}/api/database/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'h5-db-trunc-pending',
      },
      body: JSON.stringify({ prompt: 'Create table' }),
    });
    assert.equal(dbPendingRes.status, 503);
    const dbPendingBody = (await dbPendingRes.json()) as Record<string, unknown>;
    assert.equal(dbPendingBody.code, 'BILLING_SETTLEMENT_PENDING');
    assert.equal(dbPendingBody.parseErrorCode, 'AI_SCHEMA_TRUNCATED_JSON');
    assert.equal(releaseCalledCount, 0);

    // Maintenance gate blocks reconciliation during quiesce
    process.env.BILLING_WRITE_QUIESCE = 'true';
    await assert.rejects(
      () => reconcilePendingAiSettlements({ userId: 'user_h5' }),
      (err: unknown) => (err as { code?: string }).code === 'BILLING_MAINTENANCE'
    );
    delete process.env.BILLING_WRITE_QUIESCE;

    // Reconcile pending reservation after outage clears
    failSettlement = false;
    const recResult = await reconcilePendingAiSettlements({ userId: 'user_h5' });
    assert.equal(recResult.ok, true);
    assert.equal(recResult.reconciledCount, 1);
    assert.equal(recResult.failedCount, 0);
    // 50 - 3 (first request) - 2 (600 tokens = 2 credits) = 45
    assert.equal((await ctx.repo.getCreditBalance('user_h5'))!.balance, 45);
  } finally {
    if (prevQuiesce === undefined) delete process.env.BILLING_WRITE_QUIESCE;
    else process.env.BILLING_WRITE_QUIESCE = prevQuiesce;
    await srv.close();
  }

  // Test pre-migration DB resilience: markAiReservationSettlementPending unavailable/fails -> TTL extended, never released
  ctx.repo.markAiReservationSettlementPending = async () => {
    throw new Error('Could not find the function public.mark_ai_reservation_settlement_pending');
  };
  let extendedTtlCalled = 0;
  const origExtend = ctx.repo.extendAiCreditReservation.bind(ctx.repo);
  ctx.repo.extendAiCreditReservation = async (userId, requestId, ttl) => {
    extendedTtlCalled += 1;
    return origExtend(userId, requestId, ttl);
  };
  failSettlement = true;

  srv = await startTestApp({
    verifyToken: async () => ({
      userId: 'user_h5',
      email: 'user_h5@example.com',
      emailConfirmed: true,
      role: 'admin',
    }),
    resolveUserRole: async () => 'admin',
    geminiClientOverride,
  });

  try {
    const preMigRes = await fetch(`${srv.baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok',
        'Idempotency-Key': 'h5-premig-fallback',
      },
      body: JSON.stringify({
        modelId: 'gemini-4-hydrogen',
        mode: 'ask',
        prompt: 'Explain',
      }),
    });
    assert.equal(preMigRes.status, 200);
    const sse = parseSseEvents(await preMigRes.text());
    assert.equal(sse.find((e) => e.event === 'error')?.data.code, 'BILLING_SETTLEMENT_PENDING');
    assert.equal(releaseCalledCount, 0);
    assert.ok(extendedTtlCalled >= 1);
  } finally {
    await srv.close();
    setBillingRepositoryForTests(null);
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

test('5. Local additive SQL migration defines settlement_pending constraints, RPCs, reaper guard, and service_role grants cleanly', () => {
  const migPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261221_ai_reservation_settlement_recovery.sql'
  );
  const sql = fs.readFileSync(migPath, 'utf8');
  assert.ok(sql.includes("'settlement_pending'"));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.mark_ai_reservation_settlement_pending'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.reconcile_pending_ai_settlements'));
  assert.ok(sql.includes("IF v_res.status IN ('reserved', 'settlement_pending') THEN"));
  assert.ok(sql.includes("AND status = 'reserved'\n     AND expires_at < v_now"));
  assert.ok(sql.includes('TO service_role;'));
});
