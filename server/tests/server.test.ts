import assert from 'node:assert';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import type { VerifiedTokenClaims } from '../middleware/authMiddleware.ts';

function makeToken(sub: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

const REGULAR_USER: VerifiedTokenClaims = {
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'builder@projectforge.test',
  emailConfirmed: true,
  displayName: 'Builder User',
};

const REGULAR_TOKEN = makeToken(REGULAR_USER.userId);

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = createApp({
    verifyToken: async (token) => (token === REGULAR_TOKEN ? REGULAR_USER : null),
    resolveUserRole: async () => 'user',
  });
  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind port');
  }
  try {
    await run(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

test('1. Authenticated Billing Plans API Returns 4 Active Tiers', async () => {
  await withServer(async (base) => {
    const unauth = await fetch(`${base}/api/billing/plans`);
    assert.strictEqual(unauth.status, 401);

    const res = await fetch(`${base}/api/billing/plans`, {
      headers: { Authorization: `Bearer ${REGULAR_TOKEN}` },
    });
    assert.strictEqual(res.status, 200);
    const data = (await res.json()) as { plans: unknown[]; paymentProviders: unknown[] };
    assert.ok(Array.isArray(data.plans));
    assert.strictEqual(data.plans.length, 4);
    assert.ok(Array.isArray(data.paymentProviders));
  });
});

test('2. Unauthenticated Admin Request Blocks with 401 AUTH_REQUIRED', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/admin/overview`);
    assert.strictEqual(res.status, 401);
    const data = (await res.json()) as { code?: string };
    assert.strictEqual(data.code, 'AUTH_REQUIRED');
  });
});

test('3. Regular User Session and Admin RBAC Enforcement', async () => {
  await withServer(async (base) => {
    const authRes = await fetch(`${base}/api/auth/session`, {
      headers: { Authorization: `Bearer ${REGULAR_TOKEN}` },
    });
    assert.strictEqual(authRes.status, 200);
    const sessionJson = (await authRes.json()) as { user: { isAdmin: boolean } };
    assert.strictEqual(sessionJson.user.isAdmin, false);

    const adminOverviewRes = await fetch(`${base}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${REGULAR_TOKEN}` },
    });
    assert.strictEqual(adminOverviewRes.status, 403);

    const patchPlanRes = await fetch(`${base}/api/admin/plans/starter`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        Authorization: `Bearer ${REGULAR_TOKEN}`,
      },
      body: JSON.stringify({ monthlyAiCredits: 99999 }),
    });
    assert.strictEqual(patchPlanRes.status, 403);
  });
});

test('4. Payment Checkout without Provider Keys Returns 503', async () => {
  const prevStripe = process.env['STRIPE_SECRET_KEY'];
  delete process.env['STRIPE_SECRET_KEY'];
  try {
    await withServer(async (base) => {
      const checkoutRes = await fetch(`${base}/api/billing/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${REGULAR_TOKEN}`,
        },
        body: JSON.stringify({ planId: 'pro', billingCycle: 'monthly', provider: 'stripe' }),
      });
      assert.strictEqual(checkoutRes.status, 503);
      const data = (await checkoutRes.json()) as { code?: string };
      assert.strictEqual(data.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');
    });
  } finally {
    if (prevStripe !== undefined) process.env['STRIPE_SECRET_KEY'] = prevStripe;
  }
});

test('5. AI Chat Endpoint Enforces Authentication and Credit Quota / Provider Config', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  delete process.env['GEMINI_API_KEY'];
  try {
    await withServer(async (base) => {
      const unauthRes = await fetch(`${base}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hello' }),
      });
      assert.strictEqual(unauthRes.status, 401);

      const chatRes = await fetch(`${base}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${REGULAR_TOKEN}`,
        },
        body: JSON.stringify({
          modelId: 'gemini-4-hydrogen',
          prompt: 'Build a test component',
          mode: 'edit',
          projectName: 'Test Project',
          framework: 'React + Vite',
          files: [],
          history: [],
        }),
      });
      // Either SSE stream completes with error event (200) or returns quota/config status (402/503)
      assert.ok(chatRes.status === 200 || chatRes.status === 402 || chatRes.status === 503);
      await chatRes.text();
    });
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
  }
});

test('6. Usage Metering and Deployment Quota Sync', async () => {
  await withServer(async (base) => {
    const syncRes = await fetch(`${base}/api/usage/sync-metrics`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        Authorization: `Bearer ${REGULAR_TOKEN}`,
      },
      body: JSON.stringify({ projectCount: 2, storageMb: 45.2 }),
    });
    assert.strictEqual(syncRes.status, 200);

    const deployMeterRes = await fetch(`${base}/api/usage/record-deployment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        Authorization: `Bearer ${REGULAR_TOKEN}`,
      },
    });
    assert.strictEqual(deployMeterRes.status, 200);
  });
});
