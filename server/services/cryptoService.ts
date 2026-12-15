import crypto from 'node:crypto';

const ENVELOPE_PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const HKDF_SALT = Buffer.from('projectforge-secrets-v1', 'utf8');
const HKDF_INFO = Buffer.from('aes-256-gcm-field-encryption', 'utf8');

export type SecretContext = 'api_key' | 'github_token' | 'env_var';

function parseMasterKeyMaterial(): Buffer {
  const raw =
    process.env['ENCRYPTION_SECRET']?.trim() ||
    process.env['APP_ENCRYPTION_KEY']?.trim() ||
    '';

  if (!raw) {
    throw Object.assign(
      new Error(
        'Server encryption key is not configured. Set ENCRYPTION_SECRET in server environment secrets before storing or reading encrypted credentials.'
      ),
      {
        code: 'ENCRYPTION_NOT_CONFIGURED',
        status: 503,
      }
    );
  }

  let keyInput: Buffer;
  if (/^[0-9a-f]{64}$/i.test(raw)) {
    keyInput = Buffer.from(raw, 'hex');
  } else if (/^[A-Za-z0-9+/=]{43,44}$/.test(raw)) {
    const decoded = Buffer.from(raw, 'base64');
    keyInput = decoded.length === 32 ? decoded : Buffer.from(raw, 'utf8');
  } else {
    if (raw.length < 32) {
      throw Object.assign(
        new Error(
          'ENCRYPTION_SECRET must be at least 32 characters (or a 64-char hex / 32-byte base64 key).'
        ),
        {
          code: 'ENCRYPTION_KEY_TOO_WEAK',
          status: 500,
        }
      );
    }
    keyInput = Buffer.from(raw, 'utf8');
  }

  const derived = crypto.hkdfSync('sha256', keyInput, HKDF_SALT, HKDF_INFO, 32);
  return Buffer.from(derived);
}

export function isEncryptionConfigured(): boolean {
  try {
    parseMasterKeyMaterial();
    return true;
  } catch {
    return false;
  }
}

export function isEncryptedPayload(value: string | null | undefined): boolean {
  if (typeof value !== 'string' || !value.startsWith(ENVELOPE_PREFIX)) {
    return false;
  }
  const parts = value.slice(ENVELOPE_PREFIX.length).split(':');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

/**
 * Encrypts a sensitive string using AES-256-GCM.
 * Optional `aad` binds ciphertext to a specific secret context or record scope.
 * Never falls back to plaintext when ENCRYPTION_SECRET is missing.
 */
export function encryptSecret(
  plaintext: string,
  aad?: SecretContext | string
): string {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw Object.assign(new Error('Secret value to encrypt cannot be empty.'), {
      code: 'INVALID_SECRET_INPUT',
      status: 400,
    });
  }

  const key = parseMasterKeyMaterial();
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  if (aad) {
    cipher.setAAD(Buffer.from(aad, 'utf8'));
  }

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${ENVELOPE_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/**
 * Decrypts an `enc:v1:...` AES-256-GCM envelope.
 * Rejects plaintext, malformed envelopes, tampered tags, or mismatched AAD.
 */
export function decryptSecret(
  envelope: string,
  aad?: SecretContext | string
): string {
  if (!isEncryptedPayload(envelope)) {
    throw Object.assign(new Error('Invalid or unencrypted secret payload.'), {
      code: 'INVALID_ENCRYPTED_PAYLOAD',
      status: 500,
    });
  }

  const parts = envelope.slice(ENVELOPE_PREFIX.length).split(':');
  const [ivB64, tagB64, dataB64] = parts;

  const key = parseMasterKeyMaterial();
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(dataB64, 'base64url');

  if (iv.length !== IV_LENGTH_BYTES || tag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw Object.assign(new Error('Malformed encrypted payload parameters.'), {
      code: 'INVALID_ENCRYPTED_PAYLOAD',
      status: 500,
    });
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  if (aad) {
    decipher.setAAD(Buffer.from(aad, 'utf8'));
  }

  decipher.setAuthTag(tag);

  try {
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw Object.assign(new Error('Failed to decrypt secret payload.'), {
      code: 'DECRYPTION_FAILED',
      status: 500,
    });
  }
}

export function getSecretLast4(plaintext: string): string {
  const clean = plaintext.trim();
  if (clean.length <= 4) return '****';
  return clean.slice(-4);
}

export function maskSecret(plaintext: string): string {
  const clean = plaintext.trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 2)}••••••${clean.slice(-4)}`;
}
