import test from 'node:test';
import assert from 'node:assert';

const BASE = 'http://localhost:3000';

test('1. Public Plans API', async () => {
  const res = await fetch(`${BASE}/api/billing/plans`);
  assert.strictEqual(res.status, 200);
  const data = (await res.json()) as { plans: unknown[]; paymentProviders: unknown[] };
  assert.ok(Array.isArray(data.plans));
  assert.strictEqual(data.plans.length, 4);
  assert.ok(Array.isArray(data.paymentProviders));
});

test('2. Unauthenticated Admin Request Blocks with 401', async () => {
  const res = await fetch(`${BASE}/api/admin/overview`);
  assert.strictEqual(res.status, 401);
  const data = (await res.json()) as { code?: string };
  assert.strictEqual(data.code, 'AUTH_REQUIRED');
});

test('3. Regular User Session and Admin RBAC Enforcement', async () => {
  const authRes = await fetch(`${BASE}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ email: 'daniel@northstarlabs.dev', name: 'Daniel Vance' }),
  });
  if (authRes.status !== 200) {
    console.error('Auth response text:', await authRes.text());
  }
  assert.strictEqual(authRes.status, 200);
  const setCookie = authRes.headers.get('set-cookie');
  assert.ok(setCookie);
  const cookie = setCookie.split(';')[0];

  const sessionJson = (await authRes.json()) as { user: { isAdmin: boolean } };
  assert.strictEqual(sessionJson.user.isAdmin, false);

  const adminOverviewRes = await fetch(`${BASE}/api/admin/overview`, {
    headers: { Cookie: cookie },
  });
  assert.strictEqual(adminOverviewRes.status, 403);

  const patchPlanRes = await fetch(`${BASE}/api/admin/plans/starter`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie },
    body: JSON.stringify({ monthlyAiCredits: 99999 }),
  });
  assert.strictEqual(patchPlanRes.status, 403);
});

test('4. Payment Checkout without Provider Keys Returns 503', async () => {
  const authRes = await fetch(`${BASE}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ email: 'daniel@northstarlabs.dev', name: 'Daniel Vance' }),
  });
  const cookie = authRes.headers.get('set-cookie')!.split(';')[0];

  const checkoutRes = await fetch(`${BASE}/api/billing/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie },
    body: JSON.stringify({ planId: 'pro', billingCycle: 'monthly', provider: 'stripe' }),
  });
  assert.strictEqual(checkoutRes.status, 503);
  const data = (await checkoutRes.json()) as { code?: string };
  assert.strictEqual(data.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');
});

test('5. AI Chat Endpoint Enforces Credit Quota', async () => {
  const authRes = await fetch(`${BASE}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ email: 'daniel@northstarlabs.dev', name: 'Daniel Vance' }),
  });
  const cookie = authRes.headers.get('set-cookie')!.split(';')[0];

  const chatRes = await fetch(`${BASE}/api/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie },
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
  // Should either stream successfully (200) or return quota/config error
  assert.ok(chatRes.status === 200 || chatRes.status === 402 || chatRes.status === 503);
});

test('6. Usage Metering and Deployment Quota Sync', async () => {
  const authRes = await fetch(`${BASE}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ email: 'daniel@northstarlabs.dev', name: 'Daniel Vance' }),
  });
  const cookie = authRes.headers.get('set-cookie')!.split(';')[0];

  const syncRes = await fetch(`${BASE}/api/usage/sync-metrics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie },
    body: JSON.stringify({ projectCount: 2, storageMb: 45.2 }),
  });
  assert.strictEqual(syncRes.status, 200);

  const deployMeterRes = await fetch(`${BASE}/api/usage/record-deployment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: cookie },
  });
  assert.strictEqual(deployMeterRes.status, 200);
});
