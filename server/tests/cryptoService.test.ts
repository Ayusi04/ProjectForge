import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  decryptSecret,
  encryptSecret,
  getSecretLast4,
  isEncryptedPayload,
  isEncryptionConfigured,
  maskSecret,
} from '../services/cryptoService.ts';

function withTempEncryptionKey(keyValue: string | undefined, fn: () => void) {
  const prev = process.env.ENCRYPTION_SECRET;
  if (keyValue === undefined) {
    delete process.env.ENCRYPTION_SECRET;
  } else {
    process.env.ENCRYPTION_SECRET = keyValue;
  }
  try {
    fn();
  } finally {
    if (prev === undefined) {
      delete process.env.ENCRYPTION_SECRET;
    } else {
      process.env.ENCRYPTION_SECRET = prev;
    }
  }
}

test('1. Missing or weak ENCRYPTION_SECRET fails safely without plaintext fallback', () => {
  withTempEncryptionKey(undefined, () => {
    assert.strictEqual(isEncryptionConfigured(), false);
    assert.throws(
      () => encryptSecret('test-api-key', 'api_key'),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'ENCRYPTION_NOT_CONFIGURED' && err.status === 503
    );
    assert.throws(
      () => decryptSecret('enc:v1:abc:def:ghi', 'api_key'),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'ENCRYPTION_NOT_CONFIGURED' && err.status === 503
    );
  });

  withTempEncryptionKey('short-key', () => {
    assert.strictEqual(isEncryptionConfigured(), false);
    assert.throws(
      () => encryptSecret('test-api-key', 'api_key'),
      (err: Error & { code?: string }) => err.code === 'ENCRYPTION_KEY_TOO_WEAK'
    );
  });
});

test('2. AES-256-GCM encrypt/decrypt round-trip with temporary test-only key', () => {
  const testOnlyKey = crypto.randomBytes(32).toString('hex');
  withTempEncryptionKey(testOnlyKey, () => {
    assert.strictEqual(isEncryptionConfigured(), true);

    const secrets = [
      { value: 'ghp_testOnlyTokenExample1234567890', ctx: 'github_token' as const },
      { value: 'sk-test-only-api-key-abcdef9999', ctx: 'api_key' as const },
      { value: 'postgres://test-only-secret-val', ctx: 'env_var' as const },
    ];

    for (const item of secrets) {
      const encA = encryptSecret(item.value, item.ctx);
      const encB = encryptSecret(item.value, item.ctx);

      assert.ok(encA.startsWith('enc:v1:'));
      assert.strictEqual(isEncryptedPayload(encA), true);
      assert.notStrictEqual(encA, encB);
      assert.ok(!encA.includes(item.value));
      assert.strictEqual(decryptSecret(encA, item.ctx), item.value);
      assert.strictEqual(decryptSecret(encB, item.ctx), item.value);

      // Context mismatch must fail authentication
      assert.throws(() => decryptSecret(encA, 'wrong_context'), /Failed to decrypt/);
    }
  });
});

test('3. Rejects tampered ciphertext and unencrypted payloads', () => {
  const testOnlyKey = crypto.randomBytes(32).toString('base64');
  withTempEncryptionKey(testOnlyKey, () => {
    const enc = encryptSecret('secret-value-1234', 'env_var');
    const parts = enc.split(':');
    const lastChar = parts[4].slice(-1);
    parts[4] = parts[4].slice(0, -1) + (lastChar === 'A' ? 'B' : 'A');

    assert.throws(() => decryptSecret(parts.join(':'), 'env_var'), /Failed to decrypt/);
    assert.throws(() => decryptSecret('plaintext_value', 'env_var'), /Invalid or unencrypted/);
    assert.strictEqual(getSecretLast4('secret-value-1234'), '1234');
    assert.strictEqual(maskSecret('secret-value-1234'), 'se••••••1234');
  });
});

test('4. Core Supabase migration defines all 13 tables, RLS, and preserves billing schema', () => {
  const corePath = path.resolve(process.cwd(), 'supabase/migrations/20261215_core_platform_schema.sql');
  const billingPath = path.resolve(process.cwd(), 'supabase/migrations/20261214_billing_schema.sql');
  const coreSql = fs.readFileSync(corePath, 'utf8');
  const billingSql = fs.readFileSync(billingPath, 'utf8');

  const requiredTables = [
    'user_profiles',
    'projects',
    'project_files',
    'project_versions',
    'project_settings',
    'ai_generation_history',
    'deployments',
    'project_env_vars',
    'project_domains',
    'api_configurations',
    'github_integrations',
    'oauth_states',
    'user_activity_logs',
  ];

  for (const tbl of requiredTables) {
    assert.ok(coreSql.includes(`CREATE TABLE IF NOT EXISTS public.${tbl}`), `Missing ${tbl}`);
    assert.ok(coreSql.includes(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`), `RLS disabled on ${tbl}`);
    assert.ok(!billingSql.includes(`public.${tbl}`), `Duplicate billing table ${tbl}`);
  }

  assert.ok(coreSql.includes('REFERENCES auth.users(id)'));
  assert.ok(!/\bDROP\s+TABLE\b/i.test(coreSql));
  assert.ok(!/\bTRUNCATE\b/i.test(coreSql));
});
