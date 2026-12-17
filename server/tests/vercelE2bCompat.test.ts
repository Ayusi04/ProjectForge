import assert from 'node:assert';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { createApp } from '../../server.ts';
import { isE2BSdkLoaded, loadE2BSandbox } from '../cloudProviders.ts';
import type { VerifiedTokenClaims } from '../middleware/authMiddleware.ts';

const execFileAsync = promisify(execFile);

function makeToken(sub: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

const TEST_USER: VerifiedTokenClaims = {
  userId: '55555555-5555-4555-8555-555555555555',
  email: 'compat@projectforge.test',
  emailConfirmed: true,
  displayName: 'Compat Tester',
};

const TEST_TOKEN = makeToken(TEST_USER.userId);

async function withTestServer(run: (baseUrl: string) => Promise<void>) {
  const app = createApp({
    verifyToken: async (token) => (token === TEST_TOKEN ? TEST_USER : null),
    resolveUserRole: async () => 'user',
  });
  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  try {
    await run(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

test('1. /api/auth/config, /api/auth/session, and /api/cloud/providers do not initialize E2B SDK', async () => {
  const prevUrl = process.env['SUPABASE_URL'];
  const prevAnon = process.env['SUPABASE_ANON_KEY'];
  const prevService = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  const prevE2b = process.env['E2B_API_KEY'];

  process.env['SUPABASE_URL'] = 'https://example-ref.supabase.co';
  process.env['SUPABASE_ANON_KEY'] = 'anon-public-test-key';
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = 'service-role-secret-must-never-leak';
  delete process.env['E2B_API_KEY'];

  try {
    assert.strictEqual(isE2BSdkLoaded(), false, 'E2B SDK must not be loaded on app startup');

    await withTestServer(async (baseUrl) => {
      const cfgRes = await fetch(`${baseUrl}/api/auth/config`);
      assert.strictEqual(cfgRes.status, 200);
      const cfg = (await cfgRes.json()) as Record<string, unknown>;
      assert.strictEqual(cfg.configured, true);
      assert.strictEqual(cfg.url, 'https://example-ref.supabase.co');
      assert.strictEqual(cfg.anonKey, 'anon-public-test-key');
      assert.strictEqual(JSON.stringify(cfg).includes('service-role-secret-must-never-leak'), false);

      // Clear fake service-role key before exercising local synthetic token middleware checks
      delete process.env['SUPABASE_SERVICE_ROLE_KEY'];

      const sessionRes = await fetch(`${baseUrl}/api/auth/session`, {
        headers: { Authorization: `Bearer ${TEST_TOKEN}` },
      });
      assert.strictEqual(sessionRes.status, 200);
      const sessionJson = (await sessionRes.json()) as {
        authenticated: boolean;
        user: { userId: string; email: string };
      };
      assert.strictEqual(sessionJson.authenticated, true);
      assert.strictEqual(sessionJson.user.userId, TEST_USER.userId);

      const providersRes = await fetch(`${baseUrl}/api/cloud/providers`, {
        headers: { Authorization: `Bearer ${TEST_TOKEN}` },
      });
      assert.strictEqual(providersRes.status, 200);

      const startWithoutKey = await fetch(`${baseUrl}/api/cloud/workspaces/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TEST_TOKEN}`,
        },
        body: JSON.stringify({
          projectId: 'proj_e2b_lazy_test',
          providerId: 'e2b',
          files: [{ path: 'index.html', content: '<h1>hi</h1>' }],
        }),
      });
      assert.strictEqual(startWithoutKey.status, 503);
      const startBody = (await startWithoutKey.json()) as { code?: string };
      assert.strictEqual(startBody.code, 'CLOUD_PROVIDER_NOT_CONFIGURED');
    });

    assert.strictEqual(
      isE2BSdkLoaded(),
      false,
      'E2B SDK must remain unloaded until an actual configured E2B sandbox launch occurs'
    );
  } finally {
    if (prevUrl === undefined) delete process.env['SUPABASE_URL'];
    else process.env['SUPABASE_URL'] = prevUrl;
    if (prevAnon === undefined) delete process.env['SUPABASE_ANON_KEY'];
    else process.env['SUPABASE_ANON_KEY'] = prevAnon;
    if (prevService === undefined) delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
    else process.env['SUPABASE_SERVICE_ROLE_KEY'] = prevService;
    if (prevE2b === undefined) delete process.env['E2B_API_KEY'];
    else process.env['E2B_API_KEY'] = prevE2b;
  }
});

test('2. loadE2BSandbox() lazily loads E2B Sandbox class cleanly', async () => {
  const Sandbox = await loadE2BSandbox();
  assert.strictEqual(typeof Sandbox, 'function');
  assert.strictEqual(typeof Sandbox.create, 'function');
  assert.strictEqual(isE2BSdkLoaded(), true);
});

test('3. Bundled Vercel serverless entry (api/index.ts) and E2B loader run without ERR_REQUIRE_ESM when require(esm) is disabled', async () => {
  const rootDir = process.cwd();
  const outApiBundle = path.join(rootDir, '.tmp-vercel-api-verify.mjs');
  const outCloudBundle = path.join(rootDir, '.tmp-vercel-cloud-verify.mjs');

  try {
    const esbuild = await import('esbuild');
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'api/index.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: outApiBundle,
    });
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'server/cloudProviders.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: outCloudBundle,
    });

    const script = `
      import http from 'node:http';
      const { default: app } = await import(${JSON.stringify(outApiBundle)});
      if (typeof app !== 'function') throw new Error('Vercel app export is not a function');
      const server = await new Promise((resolve) => {
        const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
      });
      const port = server.address().port;
      try {
        const health = await fetch(\`http://127.0.0.1:\${port}/api/health\`);
        const cfg = await fetch(\`http://127.0.0.1:\${port}/api/auth/config\`);
        const cfgJson = await cfg.json();
        if (health.status !== 200 || cfg.status !== 200 || typeof cfgJson.configured !== 'boolean') {
          throw new Error('Unexpected response from serverless bundle');
        }
      } finally {
        await new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      }

      const cloud = await import(${JSON.stringify(outCloudBundle)});
      if (cloud.isE2BSdkLoaded() !== false) {
        throw new Error('E2B SDK should not be loaded before loadE2BSandbox()');
      }
      const Sandbox = await cloud.loadE2BSandbox();
      if (typeof Sandbox !== 'function' || typeof Sandbox.create !== 'function') {
        throw new Error('E2B Sandbox class did not load via ESM entrypoint');
      }
      console.log('VERCEL_COMPAT_OK');
    `;

    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      ['--no-experimental-require-module', '--input-type=module', '-e', script],
      {
        cwd: rootDir,
        env: {
          ...process.env,
          VERCEL: '1',
          NODE_ENV: 'production',
        },
      }
    );

    assert.ok(stdout.includes('VERCEL_COMPAT_OK'), `Unexpected stdout: ${stdout}, stderr: ${stderr}`);
  } finally {
    await fs.rm(outApiBundle, { force: true }).catch(() => {});
    await fs.rm(outCloudBundle, { force: true }).catch(() => {});
  }
});
