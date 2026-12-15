import type express from 'express';

function parseHostnameOrigin(rawHostOrUrl: string | undefined): string | null {
  const trimmed = rawHostOrUrl?.trim();
  if (!trimmed) return null;

  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isVercelRuntime(): boolean {
  return process.env['VERCEL'] === '1' || Boolean(process.env['VERCEL_ENV']?.trim());
}

export function isServerlessRuntime(): boolean {
  return isVercelRuntime() || Boolean(process.env['AWS_LAMBDA_FUNCTION_NAME']?.trim());
}

export function isProductionRuntime(): boolean {
  return (
    process.env['NODE_ENV'] === 'production' ||
    process.env['VERCEL_ENV'] === 'production'
  );
}

/**
 * Explicit allowlist of trusted origins for CSRF origin checks and OAuth callbacks.
 * Never trusts wildcard origins or arbitrary unvalidated Host headers.
 */
export function getTrustedOrigins(): Set<string> {
  const origins = new Set<string>();

  const configuredAppUrl = parseHostnameOrigin(process.env['APP_URL']);
  if (configuredAppUrl) {
    origins.add(configuredAppUrl);
  }

  const rawTrusted = process.env['TRUSTED_ORIGINS'] || '';
  for (const item of rawTrusted.split(',')) {
    const normalized = parseHostnameOrigin(item);
    if (normalized) {
      origins.add(normalized);
    }
  }

  if (isVercelRuntime()) {
    for (const vercelHost of [
      process.env['VERCEL_PROJECT_PRODUCTION_URL'],
      process.env['VERCEL_BRANCH_URL'],
      process.env['VERCEL_URL'],
    ]) {
      const normalized = parseHostnameOrigin(vercelHost);
      if (normalized) {
        origins.add(normalized);
      }
    }
  }

  if (!isProductionRuntime() && !isServerlessRuntime()) {
    const port = Number(process.env['PORT'] || 3000);
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    if (Number.isFinite(port) && port > 0) {
      origins.add(`http://localhost:${port}`);
      origins.add(`http://127.0.0.1:${port}`);
    }
  }

  return origins;
}

export function isTrustedOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  const normalized = parseHostnameOrigin(originHeader);
  if (!normalized) return false;
  return getTrustedOrigins().has(normalized);
}

export function resolveRequestOrigin(req?: express.Request): string | null {
  if (!req) return null;
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host;
  if (!hostHeader || typeof hostHeader !== 'string') return null;

  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)
      ?.split(',')[0]
      ?.trim() || req.protocol || 'https';

  const candidate = parseHostnameOrigin(`${proto}://${hostHeader.split(',')[0].trim()}`);
  if (!candidate) return null;

  return getTrustedOrigins().has(candidate) ? candidate : null;
}

export function getCanonicalAppUrl(req?: express.Request): string {
  const fromRequest = resolveRequestOrigin(req);
  if (fromRequest) return fromRequest;

  const fromAppUrl = parseHostnameOrigin(process.env['APP_URL']);
  if (fromAppUrl) return fromAppUrl;

  if (isVercelRuntime()) {
    const fromProd = parseHostnameOrigin(process.env['VERCEL_PROJECT_PRODUCTION_URL']);
    if (fromProd) return fromProd;
    const fromDeploy = parseHostnameOrigin(process.env['VERCEL_URL']);
    if (fromDeploy) return fromDeploy;
  }

  const port = Number(process.env['PORT'] || 3000);
  return `http://localhost:${Number.isFinite(port) && port > 0 ? port : 3000}`;
}
