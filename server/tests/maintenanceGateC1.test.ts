import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createApp } from '../../server.ts';
import {
  BILLING_MAINTENANCE_CODE,
  BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
  createBillingWriteQuiesceMiddleware,
  getBillingWriteQuiesceManifest,
  isBillingWriteQuiesceRoute,
  normalizeQuiescePath,
} from '../middleware/billingWriteQuiesce.ts';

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

test('C-1.1: All gated POST routes return 503 + Retry-After + no-store + BILLING_MAINTENANCE including normalized variants', async () => {
  const prev = process.env['BILLING_WRITE_QUIESCE'];
  process.env['BILLING_WRITE_QUIESCE'] = 'true';
  try {
    const app = createApp();
    await withServer(app, async (baseUrl) => {
      const sampleRoutes = [
        '/api/ai/chat',
        '/api/database/ai/generate',
        '/api/cloud/workspaces/start',
        '/api/cloud/workspaces/proj-123/exec',
        '/api/deployments',
        '/api/billing/subscription/downgrade-free',
        '/api/billing/subscription/cancel',
        '/api/billing/subscription/renew',
        '/api/billing/checkout',
        '/api/billing/verify-payment',
        '/api/billing/webhooks/stripe',
        '/api/billing/webhooks/razorpay',
        '/api/admin/users/user-abc/credits',
        // Bypass-prevention normalization variants
        '/API/AI/CHAT',
        '/api/ai/chat/',
        '/api//ai//chat///',
        '/api/Billing/Webhooks/Stripe/',
        '/api/admin/users/USER-XYZ/credits/',
      ];

      for (const route of sampleRoutes) {
        const res = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
          body: '{}',
        });
        assert.strictEqual(res.status, 503, `Expected 503 for POST ${route}, got ${res.status}`);
        assert.strictEqual(
          res.headers.get('retry-after'),
          String(BILLING_MAINTENANCE_RETRY_AFTER_SECONDS)
        );
        assert.strictEqual(res.headers.get('cache-control'), 'no-store');
        assert.strictEqual(res.headers.get('x-billing-maintenance'), '1');
        const json = (await res.json()) as {
          ok?: boolean;
          code?: string;
          retryAfterSeconds?: number;
        };
        assert.strictEqual(json.ok, false);
        assert.strictEqual(json.code, BILLING_MAINTENANCE_CODE);
        assert.strictEqual(json.retryAfterSeconds, BILLING_MAINTENANCE_RETRY_AFTER_SECONDS);
      }

      // Non-POST methods and non-gated routes remain open
      assert.strictEqual(isBillingWriteQuiesceRoute('GET', '/api/ai/chat'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('DELETE', '/api/deployments'), false);
      assert.strictEqual(isBillingWriteQuiesceRoute('PATCH', '/api/admin/users/u1/credits'), false);
      assert.strictEqual(normalizeQuiescePath('/api//AI/Chat///'), '/api/ai/chat');

      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.strictEqual(healthRes.status, 200);
      const health = (await healthRes.json()) as {
        ok?: boolean;
        billingWriteQuiesceGate?: boolean;
        billingWriteQuiesceActive?: boolean;
        inFlightBillingWrites?: number;
      };
      assert.strictEqual(health.ok, true);
      assert.strictEqual(health.billingWriteQuiesceGate, true);
      assert.strictEqual(health.billingWriteQuiesceActive, true);
      assert.strictEqual(health.inFlightBillingWrites, 0);
    });
  } finally {
    if (prev !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prev;
    else delete process.env['BILLING_WRITE_QUIESCE'];
  }
});

test('C-1.2: Webhooks return 503 before signature parsing during maintenance and enforce signatures outside maintenance', async () => {
  const prevQuiesce = process.env['BILLING_WRITE_QUIESCE'];
  const prevStripeSecret = process.env['STRIPE_WEBHOOK_SECRET'];
  const prevRzpSecret = process.env['RAZORPAY_WEBHOOK_SECRET'];
  process.env['STRIPE_WEBHOOK_SECRET'] = 'whsec_test_c1_stripe';
  process.env['RAZORPAY_WEBHOOK_SECRET'] = 'rzp_test_c1_secret';

  try {
    // During maintenance: even invalid signatures / arbitrary raw bodies return 503 + Retry-After: 30
    process.env['BILLING_WRITE_QUIESCE'] = 'true';
    await withServer(createApp(), async (baseUrl) => {
      for (const hook of ['/api/billing/webhooks/stripe', '/api/billing/webhooks/razorpay']) {
        const res = await fetch(`${baseUrl}${hook}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'stripe-signature': 't=1,v1=bad',
            'x-razorpay-signature': 'bad',
          },
          body: JSON.stringify({ id: 'evt_c1_maint', type: 'checkout.session.completed' }),
        });
        assert.strictEqual(res.status, 503, `Expected 503 on ${hook}`);
        assert.strictEqual(res.headers.get('retry-after'), '30');
        assert.strictEqual(res.headers.get('cache-control'), 'no-store');
        const body = (await res.json()) as { code?: string };
        assert.strictEqual(body.code, 'BILLING_MAINTENANCE');
      }
    });

    // Outside maintenance: signature verification runs unchanged (no mock success)
    delete process.env['BILLING_WRITE_QUIESCE'];
    await withServer(createApp(), async (baseUrl) => {
      const badStripe = await fetch(`${baseUrl}/api/billing/webhooks/stripe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': 't=1,v1=invalid' },
        body: JSON.stringify({ id: 'evt_bad', type: 'ping' }),
      });
      assert.strictEqual(badStripe.status, 400);
      assert.strictEqual(
        ((await badStripe.json()) as { code?: string }).code,
        'INVALID_WEBHOOK_SIGNATURE'
      );

      const badRzp = await fetch(`${baseUrl}/api/billing/webhooks/razorpay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'invalid' },
        body: JSON.stringify({ event: 'ping' }),
      });
      assert.strictEqual(badRzp.status, 400);
      assert.strictEqual(
        ((await badRzp.json()) as { code?: string }).code,
        'INVALID_WEBHOOK_SIGNATURE'
      );

      // Validly signed Stripe webhook succeeds normally after maintenance lifts
      const payload = JSON.stringify({
        id: `evt_c1_ok_${crypto.randomUUID()}`,
        type: 'ping',
        data: { object: { id: 'cs_noop' } },
      });
      const ts = Math.floor(Date.now() / 1000);
      const sig = crypto
        .createHmac('sha256', process.env['STRIPE_WEBHOOK_SECRET']!)
        .update(`${ts}.${payload}`)
        .digest('hex');
      const okStripe = await fetch(`${baseUrl}/api/billing/webhooks/stripe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': `t=${ts},v1=${sig}`,
        },
        body: payload,
      });
      assert.strictEqual(okStripe.status, 200);
      const okJson = (await okStripe.json()) as { ok?: boolean };
      assert.strictEqual(okJson.ok, true);

      // Protected AI route still requires authentication outside maintenance
      const unauthAi = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
        body: JSON.stringify({ prompt: 'Hello' }),
      });
      assert.strictEqual(unauthAi.status, 401);
    });
  } finally {
    if (prevQuiesce !== undefined) process.env['BILLING_WRITE_QUIESCE'] = prevQuiesce;
    else delete process.env['BILLING_WRITE_QUIESCE'];
    if (prevStripeSecret !== undefined) process.env['STRIPE_WEBHOOK_SECRET'] = prevStripeSecret;
    else delete process.env['STRIPE_WEBHOOK_SECRET'];
    if (prevRzpSecret !== undefined) process.env['RAZORPAY_WEBHOOK_SECRET'] = prevRzpSecret;
    else delete process.env['RAZORPAY_WEBHOOK_SECRET'];
  }
});

test('C-1.3: Preliminary gate-only release tracks in-flight legacy writes and blocks new ones once enabled', async () => {
  let gateEnabled = false;
  let legacyCalls = 0;
  let releaseInFlight!: () => void;
  let notifyStarted!: () => void;
  const startedPromise = new Promise<void>((resolve) => {
    notifyStarted = resolve;
  });
  const blockPromise = new Promise<void>((resolve) => {
    releaseInFlight = resolve;
  });

  const legacyApp = express();
  const gate = createBillingWriteQuiesceMiddleware({ isEnabled: () => gateEnabled });
  legacyApp.use(gate.middleware);
  legacyApp.get('/api/health', (_req, res) => {
    const state = gate.getState();
    res.json({
      ok: true,
      billingWriteQuiesceGate: state.gateInstalled,
      billingWriteQuiesceActive: state.active,
      inFlightBillingWrites: state.inFlightCount,
    });
  });
  legacyApp.post('/api/billing/checkout', async (_req, res) => {
    legacyCalls += 1;
    notifyStarted();
    await blockPromise;
    res.json({ ok: true, legacy: true });
  });

  await withServer(legacyApp, async (baseUrl) => {
    // Stage 1 running with gate off: start an in-flight legacy write
    const firstReqPromise = fetch(`${baseUrl}/api/billing/checkout`, { method: 'POST' });
    await startedPromise;

    const midHealth = (await (await fetch(`${baseUrl}/api/health`)).json()) as {
      billingWriteQuiesceGate?: boolean;
      billingWriteQuiesceActive?: boolean;
      inFlightBillingWrites?: number;
    };
    assert.strictEqual(midHealth.billingWriteQuiesceGate, true);
    assert.strictEqual(midHealth.billingWriteQuiesceActive, false);
    assert.strictEqual(midHealth.inFlightBillingWrites, 1);

    // Flip gate ON while legacy write is still in flight -> new writes blocked immediately
    gateEnabled = true;
    const blockedRes = await fetch(`${baseUrl}/api/billing/checkout`, { method: 'POST' });
    assert.strictEqual(blockedRes.status, 503);
    assert.strictEqual(legacyCalls, 1);

    // Once the in-flight legacy request finishes, drain counter drops strictly to 0
    releaseInFlight();
    const firstRes = await firstReqPromise;
    assert.strictEqual(firstRes.status, 200);

    const drainedHealth = (await (await fetch(`${baseUrl}/api/health`)).json()) as {
      billingWriteQuiesceActive?: boolean;
      inFlightBillingWrites?: number;
    };
    assert.strictEqual(drainedHealth.billingWriteQuiesceActive, true);
    assert.strictEqual(drainedHealth.inFlightBillingWrites, 0);
  });
});

test('C-1.4: Cutover runbook and reverse-proxy example stay in sync with billingWriteQuiesce manifest', () => {
  const manifest = getBillingWriteQuiesceManifest();
  assert.strictEqual(manifest.method, 'POST');
  assert.strictEqual(manifest.status, 503);
  assert.strictEqual(manifest.code, 'BILLING_MAINTENANCE');
  assert.strictEqual(manifest.retryAfterSeconds, 30);

  const runbook = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/phase-3.1.15-cutover.md'),
    'utf8'
  );
  const proxyConf = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/billing-maintenance-proxy.example.conf'),
    'utf8'
  );

  // Explicit C-1 warning and both supported safe cutover strategies documented
  assert.match(runbook, /CANNOT stop old application instances/i);
  assert.match(runbook, /Platform-Level Maintenance Routing/i);
  assert.match(runbook, /Preliminary Gate-Only Release/i);
  assert.match(runbook, /inFlightBillingWrites:\s*0/);
  assert.match(runbook, /billingWriteQuiesceGate:\s*true/);
  assert.match(runbook, /NOT.*executed against live Supabase/i);
  assert.match(runbook, /H-1/);

  // Every exact and parameterized route in the manifest appears in both runbook and proxy example
  for (const exactPath of manifest.exactPaths) {
    assert.ok(runbook.includes(`POST ${exactPath}`), `Runbook missing ${exactPath}`);
    const proxyPatternPart = exactPath.replace(/^\//, '').replace(/\//g, '/+');
    assert.ok(
      proxyConf.includes(proxyPatternPart),
      `Proxy example missing pattern for ${exactPath}`
    );
  }
  assert.ok(runbook.includes('POST /api/cloud/workspaces/:projectId/exec'));
  assert.ok(runbook.includes('POST /api/admin/users/:userId/credits'));
  assert.ok(proxyConf.includes('api/+cloud/+workspaces/+[^/]+/+exec'));
  assert.ok(proxyConf.includes('api/+admin/+users/+[^/]+/+credits'));
});
