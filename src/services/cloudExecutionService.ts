import type {
  CloudProviderId,
  CloudProviderInfo,
  CloudWorkspaceSession,
  Project,
  ProjectFile,
} from '../types';
import { authorizedFetch } from './authClientService';

export async function fetchCloudProviders(): Promise<CloudProviderInfo[]> {
  try {
    const res = await authorizedFetch('/api/cloud/providers');
    if (!res.ok) return [];
    const data = (await res.json()) as { providers?: CloudProviderInfo[] };
    return Array.isArray(data.providers) ? data.providers : [];
  } catch {
    return [];
  }
}

export async function fetchCloudWorkspace(
  projectId: string
): Promise<CloudWorkspaceSession | null> {
  try {
    const res = await authorizedFetch(`/api/cloud/workspaces/${encodeURIComponent(projectId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { workspace?: CloudWorkspaceSession | null };
    return data.workspace ?? null;
  } catch {
    return null;
  }
}

export interface StartCloudResult {
  ok: boolean;
  workspace?: CloudWorkspaceSession;
  error?: string;
  code?: string;
  envVar?: string;
}

export async function startCloudWorkspaceRequest(
  project: Project,
  providerId: CloudProviderId
): Promise<StartCloudResult> {
  try {
    const res = await authorizedFetch('/api/cloud/workspaces/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: project.id,
        projectName: project.name,
        framework: project.framework,
        providerId,
        files: project.files.map((f) => ({ path: f.path, content: f.content })),
      }),
    });

    const data = (await res.json()) as {
      workspace?: CloudWorkspaceSession;
      error?: string;
      code?: string;
      envVar?: string;
    };

    if (!res.ok || !data.workspace) {
      return {
        ok: false,
        error: data.error || `Failed to start cloud container (${res.status})`,
        code: data.code,
        envVar: data.envVar,
      };
    }

    return { ok: true, workspace: data.workspace };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach cloud execution endpoint.',
    };
  }
}

export async function stopCloudWorkspaceRequest(projectId: string): Promise<void> {
  await authorizedFetch(`/api/cloud/workspaces/${encodeURIComponent(projectId)}/stop`, {
    method: 'POST',
  }).catch(() => {});
}

export async function syncFilesToCloudWorkspace(
  projectId: string,
  files: ProjectFile[]
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await authorizedFetch(`/api/cloud/workspaces/${encodeURIComponent(projectId)}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: files.map((f) => ({ path: f.path, content: f.content })),
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && data.ok), error: data.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sync failed.' };
  }
}

export async function streamCloudCommand(params: {
  projectId: string;
  command: string;
  background?: boolean;
  onLog: (stream: 'stdout' | 'stderr' | 'system', line: string) => void;
}): Promise<{ exitCode: number; error?: string; code?: string; envVar?: string }> {
  const res = await authorizedFetch(
    `/api/cloud/workspaces/${encodeURIComponent(params.projectId)}/exec`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        command: params.command,
        background: Boolean(params.background),
      }),
    }
  );

  if (!res.ok || !res.body) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    return { exitCode: 1, error: errData.error || `Command failed (${res.status})` };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let exitCode = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;

      try {
        const parsed = JSON.parse(payload) as {
          stream?: 'stdout' | 'stderr' | 'system';
          line?: string;
          exitCode?: number;
          message?: string;
          code?: string;
          envVar?: string;
        };
        if (currentEvent === 'log' && parsed.line) {
          params.onLog(parsed.stream ?? 'stdout', parsed.line);
        } else if (currentEvent === 'error') {
          return {
            exitCode: 1,
            error: parsed.message || 'Execution failed.',
            code: parsed.code,
            envVar: parsed.envVar,
          };
        } else if (currentEvent === 'done') {
          exitCode = parsed.exitCode ?? 0;
        }
      } catch {
        // Ignore partial SSE lines
      }
    }
  }

  return { exitCode };
}

export async function startCloudDevServerRequest(params: {
  projectId: string;
  framework: string;
  onLog: (stream: 'stdout' | 'stderr' | 'system', line: string) => void;
}): Promise<{ previewUrl?: string | null; error?: string; code?: string }> {
  const res = await authorizedFetch(
    `/api/cloud/workspaces/${encodeURIComponent(params.projectId)}/dev-server`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ framework: params.framework }),
    }
  );

  if (!res.ok || !res.body) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    return { error: errData.error || `Failed to start dev server (${res.status})` };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let previewUrl: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;

      try {
        const parsed = JSON.parse(payload) as {
          stream?: 'stdout' | 'stderr' | 'system';
          line?: string;
          previewUrl?: string | null;
          message?: string;
          code?: string;
        };
        if (currentEvent === 'log' && parsed.line) {
          params.onLog(parsed.stream ?? 'stdout', parsed.line);
        } else if (currentEvent === 'error') {
          return { error: parsed.message || 'Dev server failed.', code: parsed.code };
        } else if (currentEvent === 'done') {
          previewUrl = parsed.previewUrl ?? null;
        }
      } catch {
        // Ignore partial SSE lines
      }
    }
  }

  return { previewUrl };
}
