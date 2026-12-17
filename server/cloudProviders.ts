import path from 'path';
import type { Sandbox as E2BSandbox } from 'e2b';

type E2BSandboxConstructor = typeof import('e2b').Sandbox;

let cachedE2BSandbox: E2BSandboxConstructor | null = null;
let e2bLoadPromise: Promise<E2BSandboxConstructor> | null = null;

export function isE2BSdkLoaded(): boolean {
  return cachedE2BSandbox !== null;
}

export async function loadE2BSandbox(): Promise<E2BSandboxConstructor> {
  if (cachedE2BSandbox) {
    return cachedE2BSandbox;
  }
  if (e2bLoadPromise) {
    return e2bLoadPromise;
  }

  e2bLoadPromise = (async () => {
    // Prefer the native ESM build (`e2b/dist/index.mjs`) so Node.js runtimes where
    // CJS require(esm) is unavailable do not evaluate `e2b/dist/index.js` (CJS),
    // which calls require("chalk") against ESM-only chalk@5.
    // Fall back to the package root specifier `'e2b'` for future e2b releases that
    // define an `exports` map pointing ESM imports directly to the ESM entrypoint.
    try {
      const esmMod = (await import('e2b/dist/index.mjs')) as unknown as {
        Sandbox?: E2BSandboxConstructor;
      };
      if (esmMod?.Sandbox) {
        cachedE2BSandbox = esmMod.Sandbox;
        return cachedE2BSandbox;
      }
    } catch {
      // Fall through to standard package specifier
    }

    const mod = await import('e2b');
    cachedE2BSandbox = mod.Sandbox;
    return cachedE2BSandbox;
  })().finally(() => {
    e2bLoadPromise = null;
  });

  return e2bLoadPromise;
}

export type CloudProviderId = 'e2b' | 'daytona';

export type CloudWorkspaceStatus =
  | 'stopped'
  | 'starting'
  | 'installing'
  | 'running'
  | 'error';

export interface CloudProviderInfo {
  id: CloudProviderId;
  name: string;
  description: string;
  envVarName: string;
  configured: boolean;
  optional: boolean;
}

export interface CloudFileInput {
  path: string;
  content: string;
}

export interface CloudWorkspaceSnapshot {
  workspaceId: string;
  projectId: string;
  ownerUserId: string;
  providerId: CloudProviderId;
  sandboxId: string;
  status: CloudWorkspaceStatus;
  previewUrl: string | null;
  framework: string;
  startedAt: string;
  error?: string;
}

interface ActiveSession {
  ownerUserId: string;
  snapshot: CloudWorkspaceSnapshot;
  e2bSandbox?: E2BSandbox;
  devServerPid?: number;
}

const WORKSPACE_ROOT = '/home/user/workspace';
const MAX_FILES = 80;
const MAX_TOTAL_BYTES = 2 * 1024 * 1024;
const SANDBOX_TIMEOUT_MS = 300_000;
const COMMAND_TIMEOUT_MS = 30_000;
const INSTALL_TIMEOUT_MS = 120_000;

const sessionsByProject = new Map<string, ActiveSession>();

export function getCloudProvidersStatus(): CloudProviderInfo[] {
  return [
    {
      id: 'e2b',
      name: 'E2B Cloud Sandbox',
      description: 'Optional integration · Isolated microVM containers with Node.js & Vite',
      envVarName: 'E2B_API_KEY',
      configured: Boolean(process.env.E2B_API_KEY?.trim()),
      optional: true,
    },
    {
      id: 'daytona',
      name: 'Daytona Workspace',
      description: 'Optional integration · Managed cloud development containers via Daytona API',
      envVarName: 'DAYTONA_API_KEY',
      configured: Boolean(process.env.DAYTONA_API_KEY?.trim()),
      optional: true,
    },
  ];
}

function assertSessionOwnership(session: ActiveSession, ownerUserId: string): void {
  if (session.ownerUserId !== ownerUserId) {
    throw Object.assign(
      new Error('Forbidden: you do not have permission to access this cloud workspace.'),
      { status: 403, code: 'WORKSPACE_FORBIDDEN' }
    );
  }
}

export function getWorkspaceSnapshot(
  projectId: string,
  ownerUserId?: string
): CloudWorkspaceSnapshot | null {
  const session = sessionsByProject.get(projectId);
  if (!session) return null;
  if (ownerUserId) {
    assertSessionOwnership(session, ownerUserId);
  }
  return session.snapshot;
}

function createMissingCredentialsError(providerId: CloudProviderId) {
  const envVar = providerId === 'e2b' ? 'E2B_API_KEY' : 'DAYTONA_API_KEY';
  const label = providerId === 'e2b' ? 'E2B Cloud Sandbox' : 'Daytona Workspace';
  return Object.assign(
    new Error(
      `${label} is an optional integration and is not configured yet. Add ${envVar} later to launch cloud containers; the React Sandbox and AI Builder continue to work independently.`
    ),
    {
      code: 'CLOUD_PROVIDER_NOT_CONFIGURED',
      status: 503,
      provider: providerId,
      envVar,
    }
  );
}

export function sanitizeWorkspaceFiles(
  files: CloudFileInput[]
): { path: string; fullPath: string; content: string }[] {
  if (!Array.isArray(files) || files.length === 0) {
    throw Object.assign(new Error('Workspace has no files to sync.'), { status: 400 });
  }
  if (files.length > MAX_FILES) {
    throw Object.assign(new Error(`Workspace exceeds maximum limit of ${MAX_FILES} files.`), {
      status: 400,
    });
  }

  let totalBytes = 0;
  const sanitized: { path: string; fullPath: string; content: string }[] = [];

  for (const file of files) {
    const raw = (file.path ?? '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!raw || raw.includes('..') || raw.includes('\0')) continue;
    if (/^\.env(\..+)?$/i.test(path.posix.basename(raw)) && !raw.endsWith('.env.example')) {
      continue;
    }

    const resolved = path.posix.resolve(WORKSPACE_ROOT, raw);
    if (!resolved.startsWith(`${WORKSPACE_ROOT}/`)) continue;

    const content = typeof file.content === 'string' ? file.content : '';
    totalBytes += content.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw Object.assign(new Error('Workspace payload exceeds 2 MB limit.'), { status: 400 });
    }

    sanitized.push({ path: raw, fullPath: resolved, content });
  }

  return sanitized;
}

export function validatePermittedCommand(
  rawCommand: string
): { ok: true; command: string } | { ok: false; error: string } {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { ok: false, error: 'Command cannot be empty.' };
  }
  if (trimmed.length > 300) {
    return { ok: false, error: 'Command exceeds maximum allowed length (300 chars).' };
  }
  if (/[;&|`$><\n\r\\]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Shell chaining, pipes, and redirection characters are blocked for container safety.',
    };
  }

  const tokens = trimmed.split(/\s+/);
  const bin = tokens[0];
  const arg1 = tokens[1] ?? '';

  if (bin === 'npm') {
    if (arg1 === 'install' || arg1 === 'i' || arg1 === 'ci') {
      const pkgArgs = tokens.slice(2);
      const validPkgs = pkgArgs.every((pkg) => /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9.^~*-]+)?$/i.test(pkg) || pkg === '--save-dev' || pkg === '-D');
      if (!validPkgs) {
        return { ok: false, error: 'Invalid package name argument in npm install.' };
      }
      return { ok: true, command: trimmed };
    }
    if (
      arg1 === 'run' &&
      ['dev', 'build', 'lint', 'preview', 'start'].includes(tokens[2] ?? '')
    ) {
      return { ok: true, command: trimmed };
    }
    if (['test', '-v', '--version'].includes(arg1)) {
      return { ok: true, command: trimmed };
    }
    return {
      ok: false,
      error: `Permitted npm commands: npm install, npm run dev|build|lint|start, npm test, npm -v.`,
    };
  }

  if (bin === 'npx' && arg1 === 'tsc' && tokens[2] === '--noEmit') {
    return { ok: true, command: trimmed };
  }

  if (bin === 'node' && (arg1 === '-v' || arg1 === '--version')) {
    return { ok: true, command: trimmed };
  }

  if (bin === 'pwd' && tokens.length === 1) {
    return { ok: true, command: trimmed };
  }

  if (bin === 'ls' && (tokens.length === 1 || (tokens.length === 2 && (arg1 === '-la' || arg1 === '-l')))) {
    return { ok: true, command: trimmed };
  }

  if (bin === 'cat' && tokens.length === 2 && !arg1.includes('..') && !arg1.startsWith('/')) {
    return { ok: true, command: trimmed };
  }

  return {
    ok: false,
    error: `Command "${trimmed}" is not in the permitted workspace command allowlist. Permitted: npm install, npm run dev|build|lint, npx tsc --noEmit, ls, pwd, cat <file>, node -v, npm -v.`,
  };
}

function getFrameworkDevCommand(framework: string): string {
  const lower = framework.toLowerCase();
  if (lower.includes('next')) return 'npm run dev -- -p 3000 -H 0.0.0.0';
  if (lower.includes('node') || lower.includes('api')) return 'npm run dev';
  return 'npm run dev -- --port 3000 --host 0.0.0.0';
}

async function startDaytonaWorkspace(params: {
  projectId: string;
  ownerUserId: string;
  projectName: string;
  framework: string;
  files: { path: string; fullPath: string; content: string }[];
}): Promise<CloudWorkspaceSnapshot> {
  const apiKey = process.env.DAYTONA_API_KEY?.trim();
  if (!apiKey) throw createMissingCredentialsError('daytona');

  const baseUrl = (process.env.DAYTONA_API_URL?.trim() || 'https://app.daytona.io/api').replace(
    /\/+$/,
    ''
  );

  const createRes = await fetch(`${baseUrl}/sandbox`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      name: `pf-${params.projectId.slice(0, 12)}-${Date.now()}`,
      autoStopInterval: 5,
      labels: { projectforgeProjectId: params.projectId },
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.text().catch(() => createRes.statusText);
    throw new Error(`Daytona API error (${createRes.status}): ${errBody}`);
  }

  const sandboxData = (await createRes.json()) as { id?: string };
  if (!sandboxData.id) {
    throw new Error('Daytona did not return a sandbox ID.');
  }

  const snapshot: CloudWorkspaceSnapshot = {
    workspaceId: `ws_${Date.now()}`,
    projectId: params.projectId,
    ownerUserId: params.ownerUserId,
    providerId: 'daytona',
    sandboxId: sandboxData.id,
    status: 'running',
    previewUrl: null,
    framework: params.framework,
    startedAt: new Date().toISOString(),
  };

  sessionsByProject.set(params.projectId, { ownerUserId: params.ownerUserId, snapshot });
  return snapshot;
}

export async function startCloudWorkspace(params: {
  projectId: string;
  ownerUserId: string;
  projectName: string;
  framework: string;
  providerId: CloudProviderId;
  files: CloudFileInput[];
}): Promise<CloudWorkspaceSnapshot> {
  const existing = sessionsByProject.get(params.projectId);
  if (existing) {
    assertSessionOwnership(existing, params.ownerUserId);
    await stopCloudWorkspace(params.projectId, params.ownerUserId).catch(() => {});
  }

  const cleanFiles = sanitizeWorkspaceFiles(params.files);

  if (params.providerId === 'daytona') {
    return startDaytonaWorkspace({
      projectId: params.projectId,
      ownerUserId: params.ownerUserId,
      projectName: params.projectName,
      framework: params.framework,
      files: cleanFiles,
    });
  }

  const apiKey = process.env.E2B_API_KEY?.trim();
  if (!apiKey) {
    throw createMissingCredentialsError('e2b');
  }

  const Sandbox = await loadE2BSandbox();
  const sandbox = await Sandbox.create({
    apiKey,
    timeoutMs: SANDBOX_TIMEOUT_MS,
    metadata: {
      projectId: params.projectId,
      ownerUserId: params.ownerUserId,
      framework: params.framework,
    },
  });

  await sandbox.commands.run(`mkdir -p ${WORKSPACE_ROOT}`, { timeoutMs: 10_000 });
  await sandbox.files.write(
    cleanFiles.map((f) => ({ path: f.fullPath, data: f.content }))
  );

  const previewHost = sandbox.getHost(3000);
  const snapshot: CloudWorkspaceSnapshot = {
    workspaceId: `ws_${Date.now()}`,
    projectId: params.projectId,
    ownerUserId: params.ownerUserId,
    providerId: 'e2b',
    sandboxId: sandbox.sandboxId,
    status: 'running',
    previewUrl: previewHost ? `https://${previewHost}` : null,
    framework: params.framework,
    startedAt: new Date().toISOString(),
  };

  sessionsByProject.set(params.projectId, {
    ownerUserId: params.ownerUserId,
    snapshot,
    e2bSandbox: sandbox,
  });
  return snapshot;
}

export async function stopCloudWorkspace(
  projectId: string,
  ownerUserId: string
): Promise<CloudWorkspaceSnapshot> {
  const session = sessionsByProject.get(projectId);
  if (!session) {
    return {
      workspaceId: '',
      projectId,
      ownerUserId,
      providerId: 'e2b',
      sandboxId: '',
      status: 'stopped',
      previewUrl: null,
      framework: '',
      startedAt: '',
    };
  }
  assertSessionOwnership(session, ownerUserId);

  if (session.e2bSandbox) {
    await session.e2bSandbox.kill().catch(() => {});
  } else if (session.snapshot.providerId === 'daytona' && process.env.DAYTONA_API_KEY?.trim()) {
    const baseUrl = (process.env.DAYTONA_API_URL?.trim() || 'https://app.daytona.io/api').replace(
      /\/+$/,
      ''
    );
    await fetch(`${baseUrl}/sandbox/${session.snapshot.sandboxId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${process.env.DAYTONA_API_KEY.trim()}` },
    }).catch(() => {});
  }

  sessionsByProject.delete(projectId);
  return {
    ...session.snapshot,
    status: 'stopped',
    previewUrl: null,
  };
}

export async function syncCloudWorkspaceFiles(
  projectId: string,
  ownerUserId: string,
  files: CloudFileInput[]
): Promise<{ ok: boolean; syncedCount: number }> {
  const session = sessionsByProject.get(projectId);
  if (!session) {
    throw Object.assign(new Error('No running cloud workspace found for this project.'), {
      status: 404,
      code: 'WORKSPACE_NOT_RUNNING',
    });
  }
  assertSessionOwnership(session, ownerUserId);

  const cleanFiles = sanitizeWorkspaceFiles(files);
  if (session.e2bSandbox) {
    await session.e2bSandbox.files.write(
      cleanFiles.map((f) => ({ path: f.fullPath, data: f.content }))
    );
    return { ok: true, syncedCount: cleanFiles.length };
  }

  throw Object.assign(
    new Error('Live file sync for Daytona requires active toolbox socket configuration.'),
    { status: 501 }
  );
}

export async function runCloudCommandStream(params: {
  projectId: string;
  ownerUserId: string;
  command: string;
  background?: boolean;
  onLog: (stream: 'stdout' | 'stderr' | 'system', line: string) => void;
}): Promise<{ exitCode: number }> {
  const session = sessionsByProject.get(params.projectId);
  if (!session) {
    throw Object.assign(
      new Error('Cloud workspace is stopped. Start a cloud container before executing commands.'),
      { status: 409, code: 'WORKSPACE_NOT_RUNNING' }
    );
  }
  assertSessionOwnership(session, params.ownerUserId);

  const validation = validatePermittedCommand(params.command);
  if (!validation.ok) {
    throw Object.assign(new Error(validation.error), {
      status: 400,
      code: 'COMMAND_NOT_PERMITTED',
    });
  }

  if (!session.e2bSandbox) {
    throw Object.assign(
      new Error('Selected provider does not have an active remote command channel.'),
      { status: 503, code: 'MISSING_CLOUD_CREDENTIALS' }
    );
  }

  const isInstall = validation.command.startsWith('npm install') || validation.command.startsWith('npm i') || validation.command.startsWith('npm ci');
  const timeoutMs = isInstall ? INSTALL_TIMEOUT_MS : COMMAND_TIMEOUT_MS;

  if (params.background) {
    const handle = await session.e2bSandbox.commands.run(validation.command, {
      cwd: WORKSPACE_ROOT,
      background: true,
      timeoutMs: SANDBOX_TIMEOUT_MS,
      onStdout: (data) => params.onLog('stdout', data),
      onStderr: (data) => params.onLog('stderr', data),
    });
    session.devServerPid = handle.pid;
    params.onLog('system', `Started dev server process (PID ${handle.pid}) on port 3000`);
    return { exitCode: 0 };
  }

  const result = await session.e2bSandbox.commands.run(validation.command, {
    cwd: WORKSPACE_ROOT,
    timeoutMs,
    onStdout: (data) => params.onLog('stdout', data),
    onStderr: (data) => params.onLog('stderr', data),
  });

  return { exitCode: result.exitCode };
}

export async function startCloudDevServer(params: {
  projectId: string;
  ownerUserId: string;
  framework: string;
  onLog: (stream: 'stdout' | 'stderr' | 'system', line: string) => void;
}): Promise<{ previewUrl: string | null }> {
  const session = sessionsByProject.get(params.projectId);
  if (!session) {
    throw Object.assign(new Error('Start the cloud workspace before launching the dev server.'), {
      status: 409,
      code: 'WORKSPACE_NOT_RUNNING',
    });
  }
  assertSessionOwnership(session, params.ownerUserId);

  const devCommand = getFrameworkDevCommand(params.framework);
  await runCloudCommandStream({
    projectId: params.projectId,
    ownerUserId: params.ownerUserId,
    command: devCommand,
    background: true,
    onLog: params.onLog,
  });

  if (session.e2bSandbox) {
    const host = session.e2bSandbox.getHost(3000);
    session.snapshot.previewUrl = host ? `https://${host}` : session.snapshot.previewUrl;
  }

  return { previewUrl: session.snapshot.previewUrl };
}
