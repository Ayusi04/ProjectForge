import assert from 'node:assert';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import {
  resolveServerUserRole,
  verifySupabaseJwtToken,
  type VerifiedTokenClaims,
} from '../middleware/authMiddleware.ts';
import { saveSessionToken, SESSION_COOKIE_NAME } from '../oauthHelpers.ts';
import { getBillingState } from '../services/billingStore.ts';
import {
  consumeDestructiveChallenge,
  issueDestructiveChallenge,
} from '../services/securityMiddleware.ts';

function makeSyntheticJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.synthetic_sig`;
}

const futureExp = () => Math.floor(Date.now() / 1000) + 3600;
const pastExp = () => Math.floor(Date.now() / 1000) - 120;

const USER_A: VerifiedTokenClaims = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'alice@projectforge.test',
  emailConfirmed: true,
  displayName: 'Alice Builder',
};

const USER_B: VerifiedTokenClaims = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'bob@projectforge.test',
  emailConfirmed: true,
  displayName: 'Bob Builder',
};

const ADMIN_1: VerifiedTokenClaims = {
  userId: '33333333-3333-4333-8333-333333333333',
  email: 'admin1@projectforge.test',
  emailConfirmed: true,
  displayName: 'Primary Admin',
};

const ADMIN_2: VerifiedTokenClaims = {
  userId: '44444444-4444-4444-8444-444444444444',
  email: 'admin2@projectforge.test',
  emailConfirmed: true,
  displayName: 'Secondary Admin',
};

const TOKEN_USER_A = makeSyntheticJwt({ sub: USER_A.userId, exp: futureExp() });
const TOKEN_USER_B = makeSyntheticJwt({ sub: USER_B.userId, exp: futureExp() });
const TOKEN_ADMIN_1 = makeSyntheticJwt({ sub: ADMIN_1.userId, exp: futureExp() });
const TOKEN_ADMIN_2 = makeSyntheticJwt({ sub: ADMIN_2.userId, exp: futureExp() });
const TOKEN_EXPIRED_JWT = makeSyntheticJwt({ sub: USER_A.userId, exp: pastExp() });
const TOKEN_EXPIRED_CLAIM = makeSyntheticJwt({ sub: USER_A.userId, exp: futureExp(), kind: 'expired-claim' });
const TOKEN_LOGOUT_TEST = makeSyntheticJwt({ sub: USER_A.userId, exp: futureExp(), jti: 'logout-once' });

async function startTestServer() {
  const app = createApp({
    verifyToken: async (token: string) => {
      if (token === TOKEN_USER_A || token === TOKEN_LOGOUT_TEST) {
        return { ...USER_A, exp: futureExp() };
      }
      if (token === TOKEN_USER_B) {
        return { ...USER_B, exp: futureExp() };
      }
      if (token === TOKEN_ADMIN_1) {
        return { ...ADMIN_1, exp: futureExp() };
      }
      if (token === TOKEN_ADMIN_2) {
        return { ...ADMIN_2, exp: futureExp() };
      }
      if (token === TOKEN_EXPIRED_CLAIM) {
        return { ...USER_A, exp: pastExp() };
      }
      return null;
    },
    resolveUserRole: async (claims) => {
      if (claims.userId === ADMIN_1.userId || claims.userId === ADMIN_2.userId) {
        return 'admin';
      }
      return 'user';
    },
  });

  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

test('1. Anonymous requests are denied on all protected routes while public routes stay safe', async () => {
  const srv = await startTestServer();
  try {
    const health = await fetch(`${srv.baseUrl}/api/health`);
    assert.strictEqual(health.status, 200);

    const authConfig = await fetch(`${srv.baseUrl}/api/auth/config`);
    assert.strictEqual(authConfig.status, 200);
    const cfgBody = (await authConfig.json()) as Record<string, unknown>;
    assert.ok('configured' in cfgBody);
    assert.strictEqual('serviceRoleKey' in cfgBody, false);
    assert.strictEqual('dbUrl' in cfgBody, false);

    const protectedGets = [
      '/api/auth/session',
      '/api/ai/providers',
      '/api/integrations/status',
      '/api/cloud/providers',
      '/api/cloud/workspaces/proj_1',
      '/api/github/auth/status',
      '/api/billing/plans',
      '/api/billing/overview',
      '/api/database/status',
      '/api/admin/overview',
    ];

    for (const route of protectedGets) {
      const res = await fetch(`${srv.baseUrl}${route}`, {
        headers: { 'X-Forwarded-For': '198.51.100.1' },
      });
      assert.strictEqual(res.status, 401, `Expected 401 for anonymous GET ${route}, got ${res.status}`);
      const json = (await res.json()) as { code?: string };
      assert.strictEqual(json.code, 'AUTH_REQUIRED');
    }

    const protectedPosts = [
      '/api/ai/chat',
      '/api/preview/bundle',
      '/api/usage/sync-metrics',
      '/api/database/tables',
      '/api/admin/users/111/role',
    ];
    for (const route of protectedPosts) {
      const res = await fetch(`${srv.baseUrl}${route}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          'X-Forwarded-For': '198.51.100.2',
        },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401, `Expected 401 for anonymous POST ${route}, got ${res.status}`);
    }
  } finally {
    await srv.close();
  }
});

test('2. Invalid tokens and removed passwordless login endpoint are rejected', async () => {
  const srv = await startTestServer();
  try {
    const legacyLogin = await fetch(`${srv.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Forwarded-For': '198.51.100.3',
      },
      body: JSON.stringify({ email: 'admin@example.com' }),
    });
    assert.strictEqual(legacyLogin.status, 404);

    const invalidRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: 'Bearer invalid.jwt.token',
        'X-Forwarded-For': '198.51.100.3',
      },
    });
    assert.strictEqual(invalidRes.status, 401);
    const json = (await invalidRes.json()) as { code?: string };
    assert.strictEqual(json.code, 'AUTH_INVALID_TOKEN');
  } finally {
    await srv.close();
  }
});

test('3. Expired tokens are rejected both by JWT exp and verified claims exp', async () => {
  const srv = await startTestServer();
  try {
    const jwtExpiredRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${TOKEN_EXPIRED_JWT}`,
        'X-Forwarded-For': '198.51.100.4',
      },
    });
    assert.strictEqual(jwtExpiredRes.status, 401);
    assert.strictEqual(((await jwtExpiredRes.json()) as { code?: string }).code, 'AUTH_TOKEN_EXPIRED');

    const claimExpiredRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${TOKEN_EXPIRED_CLAIM}`,
        'X-Forwarded-For': '198.51.100.4',
      },
    });
    assert.strictEqual(claimExpiredRes.status, 401);
    assert.strictEqual(((await claimExpiredRes.json()) as { code?: string }).code, 'AUTH_TOKEN_EXPIRED');
  } finally {
    await srv.close();
  }
});

test('4. Valid authenticated regular user can access user workspace, billing, and usage routes', async () => {
  const srv = await startTestServer();
  try {
    const sessionRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${TOKEN_USER_A}`,
        'X-Forwarded-For': '198.51.100.5',
      },
    });
    assert.strictEqual(sessionRes.status, 200);
    const sessionJson = (await sessionRes.json()) as {
      authenticated: boolean;
      user: { userId: string; email: string; isAdmin: boolean; role: string };
    };
    assert.strictEqual(sessionJson.authenticated, true);
    assert.strictEqual(sessionJson.user.userId, USER_A.userId);
    assert.strictEqual(sessionJson.user.email, USER_A.email);
    assert.strictEqual(sessionJson.user.isAdmin, false);
    assert.strictEqual(sessionJson.user.role, 'user');

    const plansRes = await fetch(`${srv.baseUrl}/api/billing/plans`, {
      headers: { Authorization: `Bearer ${TOKEN_USER_A}` },
    });
    assert.strictEqual(plansRes.status, 200);

    const overviewRes = await fetch(`${srv.baseUrl}/api/billing/overview`, {
      headers: { Authorization: `Bearer ${TOKEN_USER_A}` },
    });
    assert.strictEqual(overviewRes.status, 200);

    const syncRes = await fetch(`${srv.baseUrl}/api/usage/sync-metrics`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_USER_A}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ projectCount: 2, storageMb: 12 }),
    });
    assert.strictEqual(syncRes.status, 200);
  } finally {
    await srv.close();
  }
});

test('5. Admin-only routes block regular users (403) and allow verified admins (200)', async () => {
  const srv = await startTestServer();
  try {
    const adminOnlyRoutes = [
      { method: 'GET', path: '/api/admin/overview' },
      { method: 'GET', path: '/api/admin/users' },
      { method: 'GET', path: '/api/database/status' },
      { method: 'GET', path: '/api/database/tables' },
      { method: 'POST', path: '/api/admin/plans/starter', body: { monthlyAiCredits: 99999 } },
      { method: 'POST', path: '/api/database/sql/execute', body: { sql: 'SELECT 1;' } },
    ];

    for (const route of adminOnlyRoutes) {
      const res = await fetch(`${srv.baseUrl}${route.path}`, {
        method: route.method,
        headers: {
          Authorization: `Bearer ${TOKEN_USER_A}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          'X-Forwarded-For': '198.51.100.6',
        },
        body: route.body ? JSON.stringify(route.body) : undefined,
      });
      assert.strictEqual(res.status, 403, `Expected 403 for user on ${route.method} ${route.path}`);
      const json = (await res.json()) as { code?: string };
      assert.strictEqual(json.code, 'FORBIDDEN_ADMIN_ONLY');
    }

    const adminOverview = await fetch(`${srv.baseUrl}/api/admin/overview`, {
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_1}`,
        'X-Forwarded-For': '198.51.100.7',
      },
    });
    assert.strictEqual(adminOverview.status, 200);

    const dbStatus = await fetch(`${srv.baseUrl}/api/database/status`, {
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_1}`,
        'X-Forwarded-For': '198.51.100.7',
      },
    });
    assert.strictEqual(dbStatus.status, 200);
  } finally {
    await srv.close();
  }
});

test('6. Ownership & privilege escalation checks across headers, cloud workspaces, GitHub sessions, and invoices', async () => {
  const srv = await startTestServer();
  const originalFetch = globalThis.fetch;
  const originalDaytonaKey = process.env['DAYTONA_API_KEY'];

  try {
    // a) Forged headers/body cannot impersonate another user or escalate role
    const spoofRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${TOKEN_USER_A}`,
        'x-user-id': ADMIN_1.userId,
        'x-user-role': 'super_admin',
        'x-user-email': ADMIN_1.email,
        'X-Forwarded-For': '198.51.100.8',
      },
    });
    assert.strictEqual(spoofRes.status, 200);
    const spoofData = (await spoofRes.json()) as { user: { userId: string; isAdmin: boolean } };
    assert.strictEqual(spoofData.user.userId, USER_A.userId);
    assert.strictEqual(spoofData.user.isAdmin, false);

    // b) Cloud workspace ownership: User A starts a Daytona workspace, User B is forbidden (403)
    process.env['DAYTONA_API_KEY'] = 'test_daytona_key';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://app.daytona.io/api/sandbox')) {
        return new Response(JSON.stringify({ id: 'sbx_test_owner_a' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const projectId = 'proj_owned_by_a';
    const startRes = await fetch(`${srv.baseUrl}/api/cloud/workspaces/start`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_USER_A}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify({
        projectId,
        projectName: 'Alice App',
        framework: 'React + Vite',
        providerId: 'daytona',
        files: [{ path: 'src/App.tsx', content: 'export default function App(){ return null; }' }],
      }),
    });
    assert.strictEqual(startRes.status, 200);

    const ownerGet = await fetch(`${srv.baseUrl}/api/cloud/workspaces/${projectId}`, {
      headers: { Authorization: `Bearer ${TOKEN_USER_A}` },
    });
    assert.strictEqual(ownerGet.status, 200);

    const crossUserPaths = [
      { method: 'GET', path: `/api/cloud/workspaces/${projectId}` },
      { method: 'POST', path: `/api/cloud/workspaces/${projectId}/stop` },
      { method: 'POST', path: `/api/cloud/workspaces/${projectId}/sync`, body: { files: [{ path: 'a.ts', content: 'x' }] } },
      { method: 'POST', path: `/api/cloud/workspaces/${projectId}/exec`, body: { command: 'pwd' } },
      { method: 'POST', path: `/api/cloud/workspaces/${projectId}/dev-server`, body: { framework: 'React + Vite' } },
    ];

    for (const reqSpec of crossUserPaths) {
      const crossRes = await fetch(`${srv.baseUrl}${reqSpec.path}`, {
        method: reqSpec.method,
        headers: {
          Authorization: `Bearer ${TOKEN_USER_B}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: reqSpec.body ? JSON.stringify(reqSpec.body) : undefined,
      });
      assert.strictEqual(
        crossRes.status,
        403,
        `Expected 403 WORKSPACE_FORBIDDEN for User B on ${reqSpec.method} ${reqSpec.path}, got ${crossRes.status}`
      );
      const errJson = (await crossRes.json()) as { code?: string };
      assert.strictEqual(errJson.code, 'WORKSPACE_FORBIDDEN');
    }

    // c) GitHub OAuth session ownership
    const ghSid = 'gh_sid_owned_by_a';
    await saveSessionToken(
      ghSid,
      'gho_test_token_a',
      { login: 'alice-dev', name: 'Alice', avatarUrl: '', htmlUrl: 'https://github.com/alice-dev' },
      USER_A.userId
    );

    const ghStatusB = await fetch(`${srv.baseUrl}/api/github/auth/status`, {
      headers: {
        Authorization: `Bearer ${TOKEN_USER_B}`,
        Cookie: `${SESSION_COOKIE_NAME}=${ghSid}`,
      },
    });
    assert.strictEqual(ghStatusB.status, 200);
    const ghStatusBJson = (await ghStatusB.json()) as { connected: boolean; user: unknown };
    assert.strictEqual(ghStatusBJson.connected, false);
    assert.strictEqual(ghStatusBJson.user, null);

    const ghReposB = await fetch(`${srv.baseUrl}/api/github/repos`, {
      headers: {
        Authorization: `Bearer ${TOKEN_USER_B}`,
        Cookie: `${SESSION_COOKIE_NAME}=${ghSid}`,
      },
    });
    assert.strictEqual(ghReposB.status, 403);
    assert.strictEqual(((await ghReposB.json()) as { code?: string }).code, 'GITHUB_SESSION_FORBIDDEN');

    // d) Invoice ownership
    const invId = 'inv_owned_by_a_test';
    getBillingState().invoices.push({
      id: invId,
      invoiceNumber: 'INV-TEST-0001',
      userId: USER_A.userId,
      userEmail: USER_A.email,
      paymentId: 'pay_test_1',
      planId: 'pro',
      planName: 'Pro',
      billingCycle: 'monthly',
      amountCents: 4900,
      currency: 'USD',
      status: 'paid',
      periodStart: new Date().toISOString(),
      periodEnd: new Date(Date.now() + 86_400_000).toISOString(),
      issuedAt: new Date().toISOString(),
    });

    const invUserB = await fetch(`${srv.baseUrl}/api/billing/invoices/${invId}`, {
      headers: { Authorization: `Bearer ${TOKEN_USER_B}` },
    });
    assert.strictEqual(invUserB.status, 403);
    assert.strictEqual(((await invUserB.json()) as { code?: string }).code, 'INVOICE_FORBIDDEN');

    const invUserA = await fetch(`${srv.baseUrl}/api/billing/invoices/${invId}`, {
      headers: { Authorization: `Bearer ${TOKEN_USER_A}` },
    });
    assert.strictEqual(invUserA.status, 200);

    const invAdmin = await fetch(`${srv.baseUrl}/api/billing/invoices/${invId}`, {
      headers: { Authorization: `Bearer ${TOKEN_ADMIN_1}` },
    });
    assert.strictEqual(invAdmin.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDaytonaKey === undefined) {
      delete process.env['DAYTONA_API_KEY'];
    } else {
      process.env['DAYTONA_API_KEY'] = originalDaytonaKey;
    }
    await srv.close();
  }
});

test('7. Logout revokes Bearer token immediately so reuse returns 401 AUTH_TOKEN_REVOKED', async () => {
  const srv = await startTestServer();
  try {
    const before = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${TOKEN_LOGOUT_TEST}`,
        'X-Forwarded-For': '198.51.100.9',
      },
    });
    assert.strictEqual(before.status, 200);

    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_LOGOUT_TEST}`,
        Origin: 'http://localhost:3000',
        'X-Forwarded-For': '198.51.100.9',
      },
    });
    assert.strictEqual(logoutRes.status, 200);

    const after = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${TOKEN_LOGOUT_TEST}`,
        'X-Forwarded-For': '198.51.100.9',
      },
    });
    assert.strictEqual(after.status, 401);
    const json = (await after.json()) as { code?: string };
    assert.strictEqual(json.code, 'AUTH_TOKEN_REVOKED');
  } finally {
    await srv.close();
  }
});

test('8. Destructive database actions require single-use user-bound server confirmation challenge & origin checks', async () => {
  const srv = await startTestServer();
  try {
    // Untrusted origin is blocked on mutation
    const badOrigin = await fetch(`${srv.baseUrl}/api/usage/sync-metrics`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_USER_A}`,
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ projectCount: 1 }),
    });
    assert.strictEqual(badOrigin.status, 403);

    // Client-supplied approved=true alone without challenge token is rejected (409)
    const noChallenge = await fetch(`${srv.baseUrl}/api/database/tables/drop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_1}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Forwarded-For': '198.51.100.10',
      },
      body: JSON.stringify({ schema: 'public', tableName: 'temp_logs', approved: true }),
    });
    assert.strictEqual(noChallenge.status, 409);
    assert.strictEqual(
      ((await noChallenge.json()) as { code?: string }).code,
      'DESTRUCTIVE_APPROVAL_REQUIRED'
    );

    // Issue challenge for Admin 1 on DROP TABLE temp_logs
    const challengeRes = await fetch(`${srv.baseUrl}/api/database/destructive-challenge`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_1}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Forwarded-For': '198.51.100.10',
      },
      body: JSON.stringify({ action: 'tables.drop', target: 'public.temp_logs' }),
    });
    assert.strictEqual(challengeRes.status, 200);
    const { challengeToken } = (await challengeRes.json()) as { challengeToken: string };
    assert.ok(challengeToken.includes('.'));

    // Cross-admin replay is rejected with 403
    const crossAdminAttempt = await fetch(`${srv.baseUrl}/api/database/tables/drop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_2}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Destructive-Confirmation': challengeToken,
        'X-Forwarded-For': '198.51.100.10',
      },
      body: JSON.stringify({ schema: 'public', tableName: 'temp_logs' }),
    });
    assert.strictEqual(crossAdminAttempt.status, 403);

    // Valid Admin 1 attempt passes the challenge gate (fails only with 503 if SUPABASE_DB_URL is unset)
    const validAttempt = await fetch(`${srv.baseUrl}/api/database/tables/drop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_1}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Destructive-Confirmation': challengeToken,
        'X-Forwarded-For': '198.51.100.10',
      },
      body: JSON.stringify({ schema: 'public', tableName: 'temp_logs' }),
    });
    assert.notStrictEqual(validAttempt.status, 403);
    assert.notStrictEqual(validAttempt.status, 409);

    // Replay of the exact same single-use challenge token is rejected (409)
    const replayAttempt = await fetch(`${srv.baseUrl}/api/database/tables/drop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN_ADMIN_1}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Destructive-Confirmation': challengeToken,
        'X-Forwarded-For': '198.51.100.10',
      },
      body: JSON.stringify({ schema: 'public', tableName: 'temp_logs' }),
    });
    assert.strictEqual(replayAttempt.status, 409);

    // Direct unit check on single-use + target binding of destructive challenge
    const sqlChallenge = await issueDestructiveChallenge({
      userId: ADMIN_1.userId,
      action: 'sql.execute',
      target: 'DROP TABLE foo;',
    });
    const wrongTarget = await consumeDestructiveChallenge({
      challengeToken: sqlChallenge.challengeToken,
      userId: ADMIN_1.userId,
      action: 'sql.execute',
      target: 'DROP TABLE bar;',
    });
    assert.strictEqual(wrongTarget.ok, false);

    const secondChallenge = await issueDestructiveChallenge({
      userId: ADMIN_1.userId,
      action: 'sql.execute',
      target: 'DROP TABLE foo;',
    });
    const matched = await consumeDestructiveChallenge({
      challengeToken: secondChallenge.challengeToken,
      userId: ADMIN_1.userId,
      action: 'sql.execute',
      target: 'DROP TABLE foo;',
    });
    assert.strictEqual(matched.ok, true);
  } finally {
    await srv.close();
  }
});

test('9. Server role resolver never elevates unconfirmed ADMIN_EMAILS and Supabase verifier fails closed when unconfigured', async () => {
  const prevAdmins = process.env['ADMIN_EMAILS'];
  const prevUrl = process.env['SUPABASE_URL'];
  const prevServiceRole = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  try {
    process.env['ADMIN_EMAILS'] = 'verified-boss@projectforge.test';
    const unconfirmedRole = await resolveServerUserRole({
      userId: '55555555-5555-4555-8555-555555555555',
      email: 'verified-boss@projectforge.test',
      emailConfirmed: false,
    });
    assert.strictEqual(unconfirmedRole, 'user');

    const confirmedRole = await resolveServerUserRole({
      userId: '66666666-6666-4666-8666-666666666666',
      email: 'verified-boss@projectforge.test',
      emailConfirmed: true,
    });
    assert.strictEqual(confirmedRole, 'admin');

    delete process.env['SUPABASE_URL'];
    delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
    await assert.rejects(
      () => verifySupabaseJwtToken('some.jwt.token'),
      (err: Error & { status?: number; code?: string }) =>
        err.status === 503 && err.code === 'SUPABASE_NOT_CONFIGURED'
    );
  } finally {
    if (prevAdmins === undefined) delete process.env['ADMIN_EMAILS'];
    else process.env['ADMIN_EMAILS'] = prevAdmins;
    if (prevUrl === undefined) delete process.env['SUPABASE_URL'];
    else process.env['SUPABASE_URL'] = prevUrl;
    if (prevServiceRole === undefined) delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
    else process.env['SUPABASE_SERVICE_ROLE_KEY'] = prevServiceRole;
  }
});
