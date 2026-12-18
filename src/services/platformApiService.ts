import { authorizedFetch } from './authClientService';
import { formatIsoDisplayTime } from './fileService';
import type {
  ActivityLogItem,
  AiHistoryEntryDto,
  ApiConfigurationItem,
  DeploymentRecord,
  DomainRecord,
  EnvVariable,
  VercelIntegrationStatus,
} from '../types';

export class PlatformApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'PlatformApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseJsonOrThrow<T>(res: Response, fallbackMessage: string): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  } & T;
  if (!res.ok) {
    throw new PlatformApiError(
      payload?.error || `${fallbackMessage} (${res.status})`,
      res.status,
      payload?.code || 'PLATFORM_API_ERROR'
    );
  }
  return payload as T;
}

// AI Generation History
export async function fetchAiHistoryApi(
  projectId: string,
  options?: { signal?: AbortSignal; fetcher?: typeof authorizedFetch }
): Promise<AiHistoryEntryDto[]> {
  const fetchFn = options?.fetcher ?? authorizedFetch;
  const res = await fetchFn(
    `/api/projects/${encodeURIComponent(projectId)}/ai-history`,
    options?.signal ? { signal: options.signal } : undefined
  );
  const data = await parseJsonOrThrow<{ history: AiHistoryEntryDto[] }>(
    res,
    'Failed to load AI history'
  );
  return (data.history ?? []).map((h) => ({
    ...h,
    aborted: h.aborted ?? (h.status === 'aborted' || h.errorCode === 'STREAM_ABORTED'),
    timestamp: formatIsoDisplayTime(h.timestamp),
  }));
}

export async function updateAiMessageStatusApi(
  projectId: string,
  messageId: string,
  status: 'applied' | 'rejected',
  changedFiles?: string[]
): Promise<AiHistoryEntryDto> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/ai-history/${encodeURIComponent(messageId)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, changedFiles }),
    }
  );
  const data = await parseJsonOrThrow<{ message: AiHistoryEntryDto }>(
    res,
    'Failed to update AI message status'
  );
  return {
    ...data.message,
    timestamp: formatIsoDisplayTime(data.message.timestamp),
  };
}

export async function deleteAiHistoryApi(
  projectId: string,
  options?: { fromMessageId?: string; fetcher?: typeof authorizedFetch }
): Promise<{ ok: true; deletedCount: number; truncatedFromMessageId: string | null }> {
  const fetchFn = options?.fetcher ?? authorizedFetch;
  const query = options?.fromMessageId
    ? `?fromMessageId=${encodeURIComponent(options.fromMessageId)}`
    : '';
  const res = await fetchFn(
    `/api/projects/${encodeURIComponent(projectId)}/ai-history${query}`,
    {
      method: 'DELETE',
    }
  );
  return parseJsonOrThrow<{
    ok: true;
    deletedCount: number;
    truncatedFromMessageId: string | null;
  }>(
    res,
    options?.fromMessageId
      ? 'Failed to truncate AI conversation history'
      : 'Failed to clear AI conversation history'
  );
}

// Deployments & Vercel
export async function fetchVercelStatusApi(projectId?: string): Promise<VercelIntegrationStatus> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await authorizedFetch(`/api/deployments/vercel/status${query}`);
  return parseJsonOrThrow<VercelIntegrationStatus>(res, 'Failed to load Vercel integration status');
}

export async function fetchDeploymentsApi(projectId?: string): Promise<DeploymentRecord[]> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await authorizedFetch(`/api/deployments${query}`);
  const data = await parseJsonOrThrow<{ deployments: DeploymentRecord[] }>(
    res,
    'Failed to load deployments'
  );
  return (data.deployments ?? []).map((d) => ({
    ...d,
    createdAt: formatIsoDisplayTime(d.createdAt),
    updatedAt: d.updatedAt ? formatIsoDisplayTime(d.updatedAt) : undefined,
  }));
}

export async function triggerDeploymentApi(input: {
  projectId: string;
  environment?: 'Production' | 'Preview';
  branch?: string;
  mode?: 'vercel' | 'sandbox';
  vercelProjectName?: string;
}): Promise<DeploymentRecord> {
  const res = await authorizedFetch('/api/deployments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ deployment: DeploymentRecord }>(
    res,
    'Failed to trigger deployment'
  );
  return {
    ...data.deployment,
    createdAt: formatIsoDisplayTime(data.deployment.createdAt),
    updatedAt: data.deployment.updatedAt ? formatIsoDisplayTime(data.deployment.updatedAt) : undefined,
  };
}

export async function syncDeploymentStatusApi(deploymentId: string): Promise<DeploymentRecord> {
  const res = await authorizedFetch(
    `/api/deployments/${encodeURIComponent(deploymentId)}/sync`,
    { method: 'POST' }
  );
  const data = await parseJsonOrThrow<{ deployment: DeploymentRecord }>(
    res,
    'Failed to sync deployment status'
  );
  return {
    ...data.deployment,
    createdAt: formatIsoDisplayTime(data.deployment.createdAt),
    updatedAt: data.deployment.updatedAt ? formatIsoDisplayTime(data.deployment.updatedAt) : undefined,
  };
}

// Environment Variables
export async function fetchEnvVarsApi(projectId?: string): Promise<EnvVariable[]> {
  const path = projectId
    ? `/api/projects/${encodeURIComponent(projectId)}/env-vars`
    : '/api/env-vars';
  const res = await authorizedFetch(path);
  const data = await parseJsonOrThrow<{ envVars: Array<EnvVariable & { value_hint?: string }> }>(
    res,
    'Failed to load environment variables'
  );
  return (data.envVars ?? []).map((e) => ({
    ...e,
    value: e.maskedValue || e.value_hint || '••••••',
    updatedAt: formatIsoDisplayTime(e.updatedAt),
  }));
}

export async function upsertEnvVarApi(
  projectId: string,
  input: { key: string; value: string; environment?: 'Production' | 'Preview' | 'All'; isSecret?: boolean }
): Promise<EnvVariable> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/env-vars`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  const data = await parseJsonOrThrow<{ envVar: EnvVariable & { value_hint?: string } }>(
    res,
    'Failed to save environment variable'
  );
  return {
    ...data.envVar,
    value: data.envVar.maskedValue || data.envVar.value_hint || '••••••',
    updatedAt: formatIsoDisplayTime(data.envVar.updatedAt),
  };
}

export async function updateEnvVarApi(
  projectId: string,
  envVarId: string,
  patch: { value?: string; environment?: 'Production' | 'Preview' | 'All'; isSecret?: boolean }
): Promise<EnvVariable> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/env-vars/${encodeURIComponent(envVarId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  const data = await parseJsonOrThrow<{ envVar: EnvVariable & { value_hint?: string } }>(
    res,
    'Failed to update environment variable'
  );
  return {
    ...data.envVar,
    value: data.envVar.maskedValue || data.envVar.value_hint || '••••••',
    updatedAt: formatIsoDisplayTime(data.envVar.updatedAt),
  };
}

export async function deleteEnvVarApi(projectId: string, envVarId: string): Promise<boolean> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/env-vars/${encodeURIComponent(envVarId)}`,
    { method: 'DELETE' }
  );
  const data = await parseJsonOrThrow<{ ok: true }>(res, 'Failed to delete environment variable');
  return Boolean(data.ok);
}

// Custom Domains
export async function fetchDomainsApi(projectId?: string): Promise<DomainRecord[]> {
  const path = projectId
    ? `/api/projects/${encodeURIComponent(projectId)}/domains`
    : '/api/domains';
  const res = await authorizedFetch(path);
  const data = await parseJsonOrThrow<{ domains: DomainRecord[] }>(res, 'Failed to load domains');
  return (data.domains ?? []).map((d) => ({
    ...d,
    createdAt: d.createdAt ? formatIsoDisplayTime(d.createdAt) : undefined,
    updatedAt: d.updatedAt ? formatIsoDisplayTime(d.updatedAt) : undefined,
  }));
}

export async function addDomainApi(
  projectId: string,
  domain: string,
  configureWithVercel = false
): Promise<DomainRecord> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/domains`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain, configureWithVercel }),
    }
  );
  const data = await parseJsonOrThrow<{ domain: DomainRecord }>(res, 'Failed to attach domain');
  return {
    ...data.domain,
    createdAt: data.domain.createdAt ? formatIsoDisplayTime(data.domain.createdAt) : undefined,
  };
}

export async function verifyDomainApi(projectId: string, domainId: string): Promise<DomainRecord> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(domainId)}/verify`,
    { method: 'POST' }
  );
  const data = await parseJsonOrThrow<{ domain: DomainRecord }>(res, 'Failed to verify domain');
  return {
    ...data.domain,
    updatedAt: data.domain.updatedAt ? formatIsoDisplayTime(data.domain.updatedAt) : undefined,
  };
}

export async function deleteDomainApi(projectId: string, domainId: string): Promise<boolean> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(domainId)}`,
    { method: 'DELETE' }
  );
  const data = await parseJsonOrThrow<{ ok: true }>(res, 'Failed to delete domain');
  return Boolean(data.ok);
}

// API Configurations (API Vault)
export async function fetchApiConfigurationsApi(projectId?: string): Promise<ApiConfigurationItem[]> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await authorizedFetch(`/api/api-configurations${query}`);
  const data = await parseJsonOrThrow<{ configurations: ApiConfigurationItem[] }>(
    res,
    'Failed to load API configurations'
  );
  return (data.configurations ?? []).map((c) => ({
    ...c,
    createdAt: formatIsoDisplayTime(c.createdAt),
    updatedAt: formatIsoDisplayTime(c.updatedAt),
  }));
}

export async function upsertApiConfigurationApi(input: {
  projectId?: string | null;
  provider: string;
  configName?: string;
  secret?: string;
  publicMetadata?: Record<string, unknown>;
  isActive?: boolean;
}): Promise<ApiConfigurationItem> {
  const res = await authorizedFetch('/api/api-configurations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ configuration: ApiConfigurationItem }>(
    res,
    'Failed to save API configuration'
  );
  return {
    ...data.configuration,
    createdAt: formatIsoDisplayTime(data.configuration.createdAt),
    updatedAt: formatIsoDisplayTime(data.configuration.updatedAt),
  };
}

export async function updateApiConfigurationApi(
  configId: string,
  patch: {
    configName?: string;
    secret?: string;
    publicMetadata?: Record<string, unknown>;
    isActive?: boolean;
  }
): Promise<ApiConfigurationItem> {
  const res = await authorizedFetch(
    `/api/api-configurations/${encodeURIComponent(configId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  const data = await parseJsonOrThrow<{ configuration: ApiConfigurationItem }>(
    res,
    'Failed to update API configuration'
  );
  return {
    ...data.configuration,
    createdAt: formatIsoDisplayTime(data.configuration.createdAt),
    updatedAt: formatIsoDisplayTime(data.configuration.updatedAt),
  };
}

export async function deleteApiConfigurationApi(configId: string): Promise<boolean> {
  const res = await authorizedFetch(
    `/api/api-configurations/${encodeURIComponent(configId)}`,
    { method: 'DELETE' }
  );
  const data = await parseJsonOrThrow<{ ok: true }>(res, 'Failed to delete API configuration');
  return Boolean(data.ok);
}

// Activity Logs
export async function fetchActivityLogsApi(filters?: {
  projectId?: string;
  severity?: string;
  limit?: number;
}): Promise<ActivityLogItem[]> {
  const params = new URLSearchParams();
  if (filters?.projectId) params.set('projectId', filters.projectId);
  if (filters?.severity) params.set('severity', filters.severity);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const query = params.toString() ? `?${params.toString()}` : '';

  const res = await authorizedFetch(`/api/activity-logs${query}`);
  const data = await parseJsonOrThrow<{ logs: ActivityLogItem[] }>(res, 'Failed to load activity logs');
  return (data.logs ?? []).map((l) => ({
    ...l,
    createdAt: formatIsoDisplayTime(l.createdAt),
  }));
}
