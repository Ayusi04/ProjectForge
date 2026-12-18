import crypto from 'node:crypto';
import {
  decryptSecret,
  encryptSecret,
  getSecretLast4,
  isEncryptedPayload,
  isEncryptionConfigured,
  maskSecret,
} from './cryptoService.ts';
import { getSupabaseAdminClient } from './supabaseService.ts';
import { assertAndRecordDeployment } from './usageService.ts';
import {
  assertValidUuid,
  isValidUuid,
  type DbAiHistoryRow,
  type DbProjectFileRow,
  type DbProjectRow,
} from './workspaceService.ts';

export interface DbDeploymentRow {
  id: string;
  project_id: string;
  user_id: string;
  environment: 'Production' | 'Preview';
  branch: string;
  commit_sha: string | null;
  provider: string;
  external_deployment_id: string | null;
  status: 'Queued' | 'Building' | 'Live' | 'Failed' | 'Canceled';
  duration_ms: number | null;
  deploy_url: string | null;
  logs: string[] | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface DbProjectEnvVarRow {
  id: string;
  project_id: string;
  user_id: string;
  key: string;
  encrypted_value: string;
  value_hint: string | null;
  environment: 'Production' | 'Preview' | 'All';
  is_secret: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbProjectDomainRow {
  id: string;
  project_id: string;
  user_id: string;
  domain: string;
  ssl_status: 'Verified' | 'Pending DNS' | 'Failed';
  target: string;
  verification_record: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface DbApiConfigurationRow {
  id: string;
  user_id: string;
  project_id: string | null;
  provider: string;
  config_name: string;
  encrypted_secret: string | null;
  key_last4: string | null;
  public_metadata: Record<string, unknown> | null;
  is_active: boolean;
  last_verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbActivityLogRow {
  id: string;
  user_id: string | null;
  project_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  severity: 'info' | 'warning' | 'critical';
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface DeploymentRecordDto {
  id: string;
  projectId: string;
  projectName: string;
  environment: 'Production' | 'Preview';
  branch: string;
  commitSha: string;
  provider: string;
  externalDeploymentId: string | null;
  isSimulated: boolean;
  status: 'Queued' | 'Building' | 'Live' | 'Failed' | 'Canceled';
  duration: string;
  durationMs: number | null;
  url: string;
  logs: string[];
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface EnvVarDto {
  id: string;
  projectId: string;
  projectName: string;
  key: string;
  maskedValue: string;
  hasValue: boolean;
  environment: 'Production' | 'Preview' | 'All';
  isSecret: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DomainDto {
  id: string;
  projectId: string;
  projectName: string;
  domain: string;
  sslStatus: 'Verified' | 'Pending DNS' | 'Failed';
  target: string;
  vercelConfigured: boolean;
  mode: 'vercel' | 'local_record';
  verificationNote: string;
  verificationRecord: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiConfigurationDto {
  id: string;
  projectId: string | null;
  provider: string;
  configName: string;
  hasSecret: boolean;
  keyLast4: string | null;
  maskedKey: string;
  publicMetadata: Record<string, unknown>;
  isActive: boolean;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogDto {
  id: string;
  userId: string | null;
  projectId: string | null;
  projectName: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  severity: 'info' | 'warning' | 'critical';
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AiHistoryEntryDto {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  content: string;
  providerId: string | null;
  modelId: string | null;
  changedFiles: string[];
  pendingChanges: Record<string, unknown> | null;
  attachments: unknown[];
  tokensInput: number;
  tokensOutput: number;
  creditsUsed: number;
  status: 'completed' | 'failed' | 'applied' | 'rejected';
  aborted: boolean;
  errorMessage: string | null;
  errorCode: string | null;
  timestamp: string;
}

export interface VercelIntegrationStatusDto {
  configured: boolean;
  source: 'user_config' | 'server_env' | 'none';
  projectId: string | null;
  teamId: string | null;
}

export interface PlatformOpsDbAdapter {
  getProjectById(projectId: string): Promise<DbProjectRow | null>;
  listProjectsByUser(userId: string): Promise<DbProjectRow[]>;
  updateProjectStatus(projectId: string, userId: string, status: DbProjectRow['status']): Promise<void>;
  listFilesByProject(projectId: string, userId: string): Promise<DbProjectFileRow[]>;

  // AI History
  listAiHistoryByProject(projectId: string, userId: string): Promise<DbAiHistoryRow[]>;
  getAiHistoryById(messageId: string): Promise<DbAiHistoryRow | null>;
  insertAiHistory(input: {
    project_id: string;
    user_id: string;
    role: 'user' | 'assistant';
    content: string;
    provider_id: string | null;
    model_id: string | null;
    changed_files: string[];
    pending_changes: Record<string, unknown> | null;
    attachments: unknown[];
    tokens_input: number;
    tokens_output: number;
    credits_used: number;
    status: 'completed' | 'failed' | 'applied' | 'rejected';
    error_message: string | null;
    error_code: string | null;
  }): Promise<DbAiHistoryRow>;
  updateAiHistory(
    messageId: string,
    userId: string,
    patch: Partial<{
      status: 'completed' | 'failed' | 'applied' | 'rejected';
      pending_changes: Record<string, unknown> | null;
      changed_files: string[];
    }>
  ): Promise<DbAiHistoryRow>;
  deleteAiHistoryRows?(
    projectId: string,
    userId: string,
    messageIds?: string[]
  ): Promise<number>;
  getProjectSettingsForAi?(
    projectId: string,
    userId: string
  ): Promise<{ default_model_id: string | null; custom_system_prompt: string | null } | null>;

  // Deployments
  listDeploymentsByUser(userId: string, projectId?: string): Promise<DbDeploymentRow[]>;
  getDeploymentById(deploymentId: string): Promise<DbDeploymentRow | null>;
  insertDeployment(input: {
    project_id: string;
    user_id: string;
    environment: 'Production' | 'Preview';
    branch: string;
    commit_sha: string | null;
    provider: string;
    external_deployment_id: string | null;
    status: 'Queued' | 'Building' | 'Live' | 'Failed' | 'Canceled';
    duration_ms: number | null;
    deploy_url: string | null;
    logs: string[];
    finished_at: string | null;
  }): Promise<DbDeploymentRow>;
  updateDeployment(
    deploymentId: string,
    userId: string,
    patch: Partial<{
      status: 'Queued' | 'Building' | 'Live' | 'Failed' | 'Canceled';
      duration_ms: number | null;
      deploy_url: string | null;
      logs: string[];
      finished_at: string | null;
    }>
  ): Promise<DbDeploymentRow>;

  // Environment Variables
  listEnvVarsByUser(userId: string, projectId?: string): Promise<DbProjectEnvVarRow[]>;
  getEnvVarById(envVarId: string): Promise<DbProjectEnvVarRow | null>;
  upsertEnvVar(input: {
    project_id: string;
    user_id: string;
    key: string;
    encrypted_value: string;
    value_hint: string;
    environment: 'Production' | 'Preview' | 'All';
    is_secret: boolean;
  }): Promise<DbProjectEnvVarRow>;
  updateEnvVar(
    envVarId: string,
    userId: string,
    patch: Partial<{
      encrypted_value: string;
      value_hint: string;
      environment: 'Production' | 'Preview' | 'All';
      is_secret: boolean;
    }>
  ): Promise<DbProjectEnvVarRow>;
  deleteEnvVar(envVarId: string, userId: string): Promise<boolean>;

  // Domains
  listDomainsByUser(userId: string, projectId?: string): Promise<DbProjectDomainRow[]>;
  getDomainById(domainId: string): Promise<DbProjectDomainRow | null>;
  getDomainByName(domain: string): Promise<DbProjectDomainRow | null>;
  insertDomain(input: {
    project_id: string;
    user_id: string;
    domain: string;
    ssl_status: 'Verified' | 'Pending DNS' | 'Failed';
    target: string;
    verification_record: Record<string, unknown> | null;
  }): Promise<DbProjectDomainRow>;
  updateDomain(
    domainId: string,
    userId: string,
    patch: Partial<{
      ssl_status: 'Verified' | 'Pending DNS' | 'Failed';
      target: string;
      verification_record: Record<string, unknown> | null;
    }>
  ): Promise<DbProjectDomainRow>;
  deleteDomain(domainId: string, userId: string): Promise<boolean>;

  // API Configurations
  listApiConfigurationsByUser(userId: string, projectId?: string): Promise<DbApiConfigurationRow[]>;
  getApiConfigurationById(configId: string): Promise<DbApiConfigurationRow | null>;
  findApiConfigurationByKey(params: {
    userId: string;
    projectId: string | null;
    provider: string;
    configName: string;
  }): Promise<DbApiConfigurationRow | null>;
  insertApiConfiguration(input: {
    user_id: string;
    project_id: string | null;
    provider: string;
    config_name: string;
    encrypted_secret: string | null;
    key_last4: string | null;
    public_metadata: Record<string, unknown>;
    is_active: boolean;
    last_verified_at: string | null;
  }): Promise<DbApiConfigurationRow>;
  updateApiConfiguration(
    configId: string,
    userId: string,
    patch: Partial<{
      config_name: string;
      encrypted_secret: string | null;
      key_last4: string | null;
      public_metadata: Record<string, unknown>;
      is_active: boolean;
      last_verified_at: string | null;
    }>
  ): Promise<DbApiConfigurationRow>;
  deleteApiConfiguration(configId: string, userId: string): Promise<boolean>;

  // Activity Logs (append + read-only)
  insertActivityLog(input: {
    user_id: string | null;
    project_id?: string | null;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    severity?: 'info' | 'warning' | 'critical';
    ip_address?: string | null;
    user_agent?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<DbActivityLogRow>;
  listActivityLogsByUser(
    userId: string,
    filters?: { projectId?: string; severity?: string; limit?: number }
  ): Promise<DbActivityLogRow[]>;
}

const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]{0,127}$/;
const DOMAIN_HOST_REGEX = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ALLOWED_API_PROVIDERS = new Set([
  'vercel',
  'openai',
  'anthropic',
  'gemini',
  'cloudflare',
  'e2b',
  'daytona',
  'custom',
]);
const DISALLOWED_METADATA_KEYS = new Set([
  'secret',
  'apikey',
  'api_key',
  'token',
  'accesstoken',
  'access_token',
  'password',
  'privatekey',
  'private_key',
  'authorization',
]);

function httpError(
  status: number,
  code: string,
  message: string
): Error & { status: number; code: string } {
  return Object.assign(new Error(message), { status, code });
}

function throwIfSupabaseError(error: { message: string; code?: string } | null, context: string): void {
  if (!error) return;
  if (error.code === '23505') {
    throw httpError(409, 'CONFLICT', `${context}: duplicate record.`);
  }
  throw httpError(500, 'DATABASE_ERROR', `${context}: ${error.message}`);
}

function requireSingleRow<T>(data: T | null, context: string): T {
  if (!data) {
    throw httpError(500, 'DATABASE_ERROR', `${context}: empty response returned.`);
  }
  return data;
}

export function validateEnvKey(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw httpError(400, 'INVALID_ENV_KEY', 'Environment variable key must be a string.');
  }
  const normalized = raw.trim().toUpperCase();
  if (!ENV_KEY_REGEX.test(normalized)) {
    throw httpError(
      400,
      'INVALID_ENV_KEY',
      'Environment variable key must start with A-Z or _ and contain only A-Z, 0-9, and _.'
    );
  }
  return normalized;
}

export function validateEnvValue(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw httpError(400, 'INVALID_ENV_VALUE', 'Environment variable value cannot be empty.');
  }
  if (raw.length > 16 * 1024) {
    throw httpError(400, 'INVALID_ENV_VALUE', 'Environment variable value exceeds 16 KB limit.');
  }
  return raw;
}

export function validateEnvEnvironment(raw: unknown): 'Production' | 'Preview' | 'All' {
  if (raw === 'Preview' || raw === 'All' || raw === 'Production') return raw;
  if (raw === undefined || raw === null || raw === '') return 'Production';
  throw httpError(400, 'INVALID_ENV_SCOPE', 'Environment must be Production, Preview, or All.');
}

export function validateDomainHostname(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw httpError(400, 'INVALID_DOMAIN', 'Domain name must be a string.');
  }
  const cleaned = raw.trim().toLowerCase().replace(/\.+$/, '');
  if (
    !cleaned ||
    cleaned.includes('://') ||
    cleaned.includes('/') ||
    cleaned.includes(':') ||
    cleaned.includes(' ') ||
    cleaned === 'localhost' ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(cleaned) ||
    !DOMAIN_HOST_REGEX.test(cleaned)
  ) {
    throw httpError(
      400,
      'INVALID_DOMAIN',
      'Enter a valid public domain name (e.g., app.example.com) without protocol or path.'
    );
  }
  return cleaned;
}

function sanitizePublicMetadata(raw: unknown): Record<string, unknown> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw httpError(400, 'INVALID_METADATA', 'publicMetadata must be a JSON object.');
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    if (DISALLOWED_METADATA_KEYS.has(cleanKey.toLowerCase())) {
      throw httpError(
        400,
        'UNSAFE_METADATA_KEY',
        `Metadata cannot include secret field "${cleanKey}". Pass credentials via the encrypted secret field.`
      );
    }
    if (typeof v === 'string') {
      out[cleanKey] = v.slice(0, 500);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[cleanKey] = v;
    }
  }
  return out;
}

function formatDurationLabel(durationMs: number | null): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '0.0s';
  }
  return `${(durationMs / 1000).toFixed(1)}s`;
}

function mapVercelReadyState(
  readyState: string | undefined
): 'Queued' | 'Building' | 'Live' | 'Failed' | 'Canceled' {
  switch ((readyState || '').toUpperCase()) {
    case 'READY':
      return 'Live';
    case 'ERROR':
      return 'Failed';
    case 'CANCELED':
      return 'Canceled';
    case 'BUILDING':
    case 'INITIALIZING':
      return 'Building';
    default:
      return 'Queued';
  }
}

function formatAiHistoryDto(row: DbAiHistoryRow): AiHistoryEntryDto {
  return {
    id: row.id,
    projectId: row.project_id,
    role: row.role,
    content: row.content,
    providerId: row.provider_id,
    modelId: row.model_id,
    changedFiles: Array.isArray(row.changed_files) ? row.changed_files : [],
    pendingChanges:
      row.pending_changes && typeof row.pending_changes === 'object' ? row.pending_changes : null,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    tokensInput: Number(row.tokens_input ?? 0),
    tokensOutput: Number(row.tokens_output ?? 0),
    creditsUsed: Number(row.credits_used ?? 0),
    status: row.status,
    aborted: row.error_code === 'STREAM_ABORTED',
    errorMessage: row.error_message,
    errorCode: row.error_code,
    timestamp: row.created_at,
  };
}

function formatDeploymentDto(row: DbDeploymentRow, projectName: string): DeploymentRecordDto {
  const provider = row.provider || 'sandbox';
  return {
    id: row.id,
    projectId: row.project_id,
    projectName,
    environment: row.environment,
    branch: row.branch || 'main',
    commitSha: row.commit_sha || 'local',
    provider,
    externalDeploymentId: row.external_deployment_id,
    isSimulated: provider !== 'vercel',
    status: row.status,
    duration: formatDurationLabel(row.duration_ms),
    durationMs: row.duration_ms,
    url: row.deploy_url || '',
    logs: Array.isArray(row.logs) ? row.logs : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at,
  };
}

function formatEnvVarDto(row: DbProjectEnvVarRow, projectName: string): EnvVarDto {
  const hint = row.value_hint && !row.value_hint.startsWith('enc:v1:') ? row.value_hint : '••••••••';
  return {
    id: row.id,
    projectId: row.project_id,
    projectName,
    key: row.key,
    maskedValue: hint,
    hasValue: isEncryptedPayload(row.encrypted_value),
    environment: row.environment,
    isSecret: Boolean(row.is_secret),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatDomainDto(row: DbProjectDomainRow, projectName: string): DomainDto {
  const vr =
    row.verification_record && typeof row.verification_record === 'object'
      ? row.verification_record
      : {};
  const vercelConfigured = Boolean((vr as { vercelConfigured?: unknown }).vercelConfigured);
  const mode = (vr as { mode?: unknown }).mode === 'vercel' ? 'vercel' : 'local_record';
  const note =
    typeof (vr as { note?: unknown }).note === 'string'
      ? String((vr as { note: string }).note)
      : vercelConfigured
        ? 'Managed via Vercel Domains API.'
        : 'Saved locally in database. Configure Vercel credentials to verify DNS and provision TLS.';

  return {
    id: row.id,
    projectId: row.project_id,
    projectName,
    domain: row.domain,
    sslStatus: row.ssl_status,
    target: row.target,
    vercelConfigured,
    mode,
    verificationNote: note,
    verificationRecord: row.verification_record,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatApiConfigurationDto(row: DbApiConfigurationRow): ApiConfigurationDto {
  const hasSecret = Boolean(row.encrypted_secret && isEncryptedPayload(row.encrypted_secret));
  const last4 = row.key_last4 || null;
  return {
    id: row.id,
    projectId: row.project_id,
    provider: row.provider,
    configName: row.config_name,
    hasSecret,
    keyLast4: last4,
    maskedKey: hasSecret ? `••••••${last4 || '****'}` : '',
    publicMetadata:
      row.public_metadata && typeof row.public_metadata === 'object' ? row.public_metadata : {},
    isActive: Boolean(row.is_active),
    lastVerifiedAt: row.last_verified_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createSupabasePlatformOpsDbAdapter(): PlatformOpsDbAdapter {
  const client = () => getSupabaseAdminClient();

  return {
    async getProjectById(projectId) {
      const { data, error } = await client()
        .from('projects')
        .select('*')
        .eq('id', projectId)
        .maybeSingle<DbProjectRow>();
      throwIfSupabaseError(error, 'Failed to load project');
      return data ?? null;
    },

    async listProjectsByUser(userId) {
      const { data, error } = await client()
        .from('projects')
        .select('*')
        .eq('user_id', userId)
        .returns<DbProjectRow[]>();
      throwIfSupabaseError(error, 'Failed to list projects');
      return data ?? [];
    },

    async updateProjectStatus(projectId, userId, status) {
      const { error } = await client()
        .from('projects')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', projectId)
        .eq('user_id', userId);
      throwIfSupabaseError(error, 'Failed to update project status');
    },

    async listFilesByProject(projectId, userId) {
      const { data, error } = await client()
        .from('project_files')
        .select('*')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .returns<DbProjectFileRow[]>();
      throwIfSupabaseError(error, 'Failed to load project files');
      return data ?? [];
    },

    async listAiHistoryByProject(projectId, userId) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .select('*')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .returns<DbAiHistoryRow[]>();
      throwIfSupabaseError(error, 'Failed to load AI generation history');
      return data ?? [];
    },

    async getAiHistoryById(messageId) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .select('*')
        .eq('id', messageId)
        .maybeSingle<DbAiHistoryRow>();
      throwIfSupabaseError(error, 'Failed to load AI message');
      return data ?? null;
    },

    async insertAiHistory(input) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .insert(input)
        .select('*')
        .single<DbAiHistoryRow>();
      throwIfSupabaseError(error, 'Failed to persist AI history turn');
      return requireSingleRow(data, 'Failed to persist AI history turn');
    },

    async updateAiHistory(messageId, userId, patch) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .update(patch)
        .eq('id', messageId)
        .eq('user_id', userId)
        .select('*')
        .single<DbAiHistoryRow>();
      throwIfSupabaseError(error, 'Failed to update AI message status');
      return requireSingleRow(data, 'Failed to update AI message status');
    },

    async deleteAiHistoryRows(projectId, userId, messageIds) {
      let query = client()
        .from('ai_generation_history')
        .delete()
        .eq('project_id', projectId)
        .eq('user_id', userId);
      if (Array.isArray(messageIds) && messageIds.length > 0) {
        query = query.in('id', messageIds);
      }
      const { data, error } = await query.select('id');
      throwIfSupabaseError(error, 'Failed to delete AI generation history');
      return Array.isArray(data) ? data.length : 0;
    },

    async getProjectSettingsForAi(projectId, userId) {
      const { data: projectRow, error: projectErr } = await client()
        .from('project_settings')
        .select('default_model_id, custom_system_prompt')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .maybeSingle<{ default_model_id: string | null; custom_system_prompt: string | null }>();
      throwIfSupabaseError(projectErr, 'Failed to load project AI settings');

      if (projectRow && (projectRow.custom_system_prompt || projectRow.default_model_id)) {
        return projectRow;
      }

      const { data: globalRow, error: globalErr } = await client()
        .from('project_settings')
        .select('default_model_id, custom_system_prompt')
        .is('project_id', null)
        .eq('user_id', userId)
        .maybeSingle<{ default_model_id: string | null; custom_system_prompt: string | null }>();
      throwIfSupabaseError(globalErr, 'Failed to load global AI settings');

      return {
        default_model_id: projectRow?.default_model_id ?? globalRow?.default_model_id ?? null,
        custom_system_prompt:
          projectRow?.custom_system_prompt ?? globalRow?.custom_system_prompt ?? null,
      };
    },

    async listDeploymentsByUser(userId, projectId) {
      let query = client()
        .from('deployments')
        .select('*')
        .eq('user_id', userId);
      if (projectId) {
        query = query.eq('project_id', projectId);
      }
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .returns<DbDeploymentRow[]>();
      throwIfSupabaseError(error, 'Failed to load deployments');
      return data ?? [];
    },

    async getDeploymentById(deploymentId) {
      const { data, error } = await client()
        .from('deployments')
        .select('*')
        .eq('id', deploymentId)
        .maybeSingle<DbDeploymentRow>();
      throwIfSupabaseError(error, 'Failed to load deployment');
      return data ?? null;
    },

    async insertDeployment(input) {
      const { data, error } = await client()
        .from('deployments')
        .insert(input)
        .select('*')
        .single<DbDeploymentRow>();
      throwIfSupabaseError(error, 'Failed to record deployment');
      return requireSingleRow(data, 'Failed to record deployment');
    },

    async updateDeployment(deploymentId, userId, patch) {
      const { data, error } = await client()
        .from('deployments')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', deploymentId)
        .eq('user_id', userId)
        .select('*')
        .single<DbDeploymentRow>();
      throwIfSupabaseError(error, 'Failed to update deployment');
      return requireSingleRow(data, 'Failed to update deployment');
    },

    async listEnvVarsByUser(userId, projectId) {
      let query = client()
        .from('project_env_vars')
        .select('*')
        .eq('user_id', userId);
      if (projectId) {
        query = query.eq('project_id', projectId);
      }
      const { data, error } = await query
        .order('updated_at', { ascending: false })
        .returns<DbProjectEnvVarRow[]>();
      throwIfSupabaseError(error, 'Failed to load environment variables');
      return data ?? [];
    },

    async getEnvVarById(envVarId) {
      const { data, error } = await client()
        .from('project_env_vars')
        .select('*')
        .eq('id', envVarId)
        .maybeSingle<DbProjectEnvVarRow>();
      throwIfSupabaseError(error, 'Failed to load environment variable');
      return data ?? null;
    },

    async upsertEnvVar(input) {
      const { data, error } = await client()
        .from('project_env_vars')
        .upsert(input, { onConflict: 'project_id,key,environment' })
        .select('*')
        .single<DbProjectEnvVarRow>();
      throwIfSupabaseError(error, 'Failed to save environment variable');
      return requireSingleRow(data, 'Failed to save environment variable');
    },

    async updateEnvVar(envVarId, userId, patch) {
      const { data, error } = await client()
        .from('project_env_vars')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', envVarId)
        .eq('user_id', userId)
        .select('*')
        .single<DbProjectEnvVarRow>();
      throwIfSupabaseError(error, 'Failed to update environment variable');
      return requireSingleRow(data, 'Failed to update environment variable');
    },

    async deleteEnvVar(envVarId, userId) {
      const { data, error } = await client()
        .from('project_env_vars')
        .delete()
        .eq('id', envVarId)
        .eq('user_id', userId)
        .select('id');
      throwIfSupabaseError(error, 'Failed to delete environment variable');
      return Array.isArray(data) && data.length > 0;
    },

    async listDomainsByUser(userId, projectId) {
      let query = client()
        .from('project_domains')
        .select('*')
        .eq('user_id', userId);
      if (projectId) {
        query = query.eq('project_id', projectId);
      }
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .returns<DbProjectDomainRow[]>();
      throwIfSupabaseError(error, 'Failed to load project domains');
      return data ?? [];
    },

    async getDomainById(domainId) {
      const { data, error } = await client()
        .from('project_domains')
        .select('*')
        .eq('id', domainId)
        .maybeSingle<DbProjectDomainRow>();
      throwIfSupabaseError(error, 'Failed to load domain');
      return data ?? null;
    },

    async getDomainByName(domain) {
      const { data, error } = await client()
        .from('project_domains')
        .select('*')
        .eq('domain', domain)
        .maybeSingle<DbProjectDomainRow>();
      throwIfSupabaseError(error, 'Failed to check domain availability');
      return data ?? null;
    },

    async insertDomain(input) {
      const { data, error } = await client()
        .from('project_domains')
        .insert(input)
        .select('*')
        .single<DbProjectDomainRow>();
      throwIfSupabaseError(error, 'Failed to add domain');
      return requireSingleRow(data, 'Failed to add domain');
    },

    async updateDomain(domainId, userId, patch) {
      const { data, error } = await client()
        .from('project_domains')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', domainId)
        .eq('user_id', userId)
        .select('*')
        .single<DbProjectDomainRow>();
      throwIfSupabaseError(error, 'Failed to update domain');
      return requireSingleRow(data, 'Failed to update domain');
    },

    async deleteDomain(domainId, userId) {
      const { data, error } = await client()
        .from('project_domains')
        .delete()
        .eq('id', domainId)
        .eq('user_id', userId)
        .select('id');
      throwIfSupabaseError(error, 'Failed to delete domain');
      return Array.isArray(data) && data.length > 0;
    },

    async listApiConfigurationsByUser(userId, projectId) {
      let query = client()
        .from('api_configurations')
        .select('*')
        .eq('user_id', userId);
      if (projectId) {
        query = query.eq('project_id', projectId);
      }
      const { data, error } = await query
        .order('updated_at', { ascending: false })
        .returns<DbApiConfigurationRow[]>();
      throwIfSupabaseError(error, 'Failed to load API configurations');
      return data ?? [];
    },

    async getApiConfigurationById(configId) {
      const { data, error } = await client()
        .from('api_configurations')
        .select('*')
        .eq('id', configId)
        .maybeSingle<DbApiConfigurationRow>();
      throwIfSupabaseError(error, 'Failed to load API configuration');
      return data ?? null;
    },

    async findApiConfigurationByKey({ userId, projectId, provider, configName }) {
      let query = client()
        .from('api_configurations')
        .select('*')
        .eq('user_id', userId)
        .eq('provider', provider)
        .eq('config_name', configName);
      query = projectId === null ? query.is('project_id', null) : query.eq('project_id', projectId);
      const { data, error } = await query.maybeSingle<DbApiConfigurationRow>();
      throwIfSupabaseError(error, 'Failed to check existing API configuration');
      return data ?? null;
    },

    async insertApiConfiguration(input) {
      const { data, error } = await client()
        .from('api_configurations')
        .insert(input)
        .select('*')
        .single<DbApiConfigurationRow>();
      throwIfSupabaseError(error, 'Failed to save API configuration');
      return requireSingleRow(data, 'Failed to save API configuration');
    },

    async updateApiConfiguration(configId, userId, patch) {
      const { data, error } = await client()
        .from('api_configurations')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', configId)
        .eq('user_id', userId)
        .select('*')
        .single<DbApiConfigurationRow>();
      throwIfSupabaseError(error, 'Failed to update API configuration');
      return requireSingleRow(data, 'Failed to update API configuration');
    },

    async deleteApiConfiguration(configId, userId) {
      const { data, error } = await client()
        .from('api_configurations')
        .delete()
        .eq('id', configId)
        .eq('user_id', userId)
        .select('id');
      throwIfSupabaseError(error, 'Failed to delete API configuration');
      return Array.isArray(data) && data.length > 0;
    },

    async insertActivityLog(input) {
      const { data, error } = await client()
        .from('user_activity_logs')
        .insert({
          user_id: input.user_id,
          project_id: input.project_id ?? null,
          action: input.action,
          resource_type: input.resource_type,
          resource_id: input.resource_id ?? null,
          severity: input.severity ?? 'info',
          ip_address: input.ip_address ?? null,
          user_agent: input.user_agent ?? null,
          metadata: input.metadata ?? {},
        })
        .select('*')
        .single<DbActivityLogRow>();
      throwIfSupabaseError(error, 'Failed to insert activity log');
      return requireSingleRow(data, 'Failed to insert activity log');
    },

    async listActivityLogsByUser(userId, filters) {
      let query = client()
        .from('user_activity_logs')
        .select('*')
        .eq('user_id', userId);
      if (filters?.projectId) {
        query = query.eq('project_id', filters.projectId);
      }
      if (filters?.severity) {
        query = query.eq('severity', filters.severity);
      }
      const limit = Math.min(200, Math.max(1, filters?.limit ?? 50));
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .limit(limit)
        .returns<DbActivityLogRow[]>();
      throwIfSupabaseError(error, 'Failed to load activity logs');
      return data ?? [];
    },
  };
}

export function createPlatformOpsService(
  customAdapter?: PlatformOpsDbAdapter,
  customFetch?: typeof fetch
) {
  const db = customAdapter ?? createSupabasePlatformOpsDbAdapter();
  const fetchImpl = customFetch ?? fetch;

  async function logEvent(input: {
    userId: string | null;
    projectId?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    severity?: 'info' | 'warning' | 'critical';
    ipAddress?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await db.insertActivityLog({
        user_id: input.userId,
        project_id: input.projectId ?? null,
        action: input.action,
        resource_type: input.resourceType,
        resource_id: input.resourceId ?? null,
        severity: input.severity ?? 'info',
        ip_address: input.ipAddress ?? null,
        user_agent: input.userAgent ?? null,
        metadata: input.metadata ?? {},
      });
    } catch {
      // Non-blocking audit trail write when storage is unavailable
    }
  }

  async function requireOwnedProject(
    projectIdRaw: string,
    userId: string,
    auditContext?: { ipAddress?: string | null; userAgent?: string | null }
  ): Promise<DbProjectRow> {
    const projectId = assertValidUuid(projectIdRaw, 'projectId');
    const project = await db.getProjectById(projectId);
    if (!project) {
      throw httpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    if (project.user_id !== userId) {
      await logEvent({
        userId,
        projectId: project.id,
        action: 'security.forbidden_project_access',
        resourceType: 'project',
        resourceId: project.id,
        severity: 'warning',
        ipAddress: auditContext?.ipAddress,
        userAgent: auditContext?.userAgent,
        metadata: { attemptedProjectId: project.id },
      });
      throw httpError(
        403,
        'PROJECT_FORBIDDEN',
        'Forbidden: you do not have permission to access this project.'
      );
    }
    return project;
  }

  async function resolveProjectNameMap(userId: string): Promise<Map<string, string>> {
    const projects = await db.listProjectsByUser(userId);
    return new Map(projects.map((p) => [p.id, p.name]));
  }

  async function resolveVercelCredentials(
    userId: string,
    projectId?: string | null
  ): Promise<{
    token: string | null;
    source: 'user_config' | 'server_env' | 'none';
    projectId: string | null;
    teamId: string | null;
  }> {
    let configs: DbApiConfigurationRow[] = [];
    try {
      configs = await db.listApiConfigurationsByUser(userId);
    } catch {
      configs = [];
    }

    const activeVercel =
      configs.find(
        (c) =>
          c.provider === 'vercel' &&
          c.is_active &&
          c.encrypted_secret &&
          projectId &&
          c.project_id === projectId
      ) ??
      configs.find(
        (c) =>
          c.provider === 'vercel' &&
          c.is_active &&
          c.encrypted_secret &&
          c.project_id === null
      ) ??
      configs.find((c) => c.provider === 'vercel' && c.is_active && c.encrypted_secret);

    if (activeVercel?.encrypted_secret) {
      const meta = activeVercel.public_metadata ?? {};
      const decryptedToken = decryptSecret(activeVercel.encrypted_secret, `api_key:${userId}:vercel`);
      return {
        token: decryptedToken,
        source: 'user_config',
        projectId:
          typeof meta.vercelProjectId === 'string' && meta.vercelProjectId.trim()
            ? meta.vercelProjectId.trim()
            : process.env.VERCEL_PROJECT_ID?.trim() || null,
        teamId:
          typeof meta.teamId === 'string' && meta.teamId.trim()
            ? meta.teamId.trim()
            : process.env.VERCEL_TEAM_ID?.trim() || null,
      };
    }

    const envToken = process.env.VERCEL_TOKEN?.trim() || '';
    if (envToken) {
      return {
        token: envToken,
        source: 'server_env',
        projectId: process.env.VERCEL_PROJECT_ID?.trim() || null,
        teamId: process.env.VERCEL_TEAM_ID?.trim() || null,
      };
    }

    return {
      token: null,
      source: 'none',
      projectId: process.env.VERCEL_PROJECT_ID?.trim() || null,
      teamId: process.env.VERCEL_TEAM_ID?.trim() || null,
    };
  }

  return {
    logEvent,

    // --- 1. AI Generation History ---

    async listAiHistory(projectIdRaw: string, userId: string): Promise<AiHistoryEntryDto[]> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const rows = await db.listAiHistoryByProject(project.id, userId);
      return rows.map(formatAiHistoryDto);
    },

    async verifyAiChatProjectAccess(projectIdRaw: string, userId: string): Promise<DbProjectRow> {
      return requireOwnedProject(projectIdRaw, userId);
    },

    async getAiProjectSettings(
      projectIdRaw: string,
      userId: string
    ): Promise<{ defaultModelId: string | null; customSystemPrompt: string | null }> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      if (!db.getProjectSettingsForAi) {
        return { defaultModelId: null, customSystemPrompt: null };
      }
      const row = await db.getProjectSettingsForAi(project.id, userId);
      return {
        defaultModelId:
          typeof row?.default_model_id === 'string' && row.default_model_id.trim()
            ? row.default_model_id.trim()
            : null,
        customSystemPrompt:
          typeof row?.custom_system_prompt === 'string' && row.custom_system_prompt.trim()
            ? row.custom_system_prompt.trim()
            : null,
      };
    },

    async recordAiChatTurn(params: {
      projectId: string;
      userId: string;
      prompt: string;
      providerId: string;
      modelId: string;
      responseContent?: string;
      changedFiles?: string[];
      pendingChanges?: Record<string, unknown> | null;
      attachments?: Array<{
        id?: string;
        name: string;
        kind: string;
        sizeLabel?: string;
        truncated?: boolean;
        omittedReason?: string;
      }>;
      tokensInput?: number;
      tokensOutput?: number;
      creditsUsed?: number;
      aborted?: boolean;
      errorMessage?: string | null;
      errorCode?: string | null;
    }): Promise<{ userMessage: AiHistoryEntryDto; assistantMessage: AiHistoryEntryDto }> {
      const project = await requireOwnedProject(params.projectId, params.userId);
      const safeAttachments = Array.isArray(params.attachments)
        ? params.attachments.slice(0, 5).map((att, idx) => ({
            id: typeof att.id === 'string' && att.id.trim() ? att.id.trim().slice(0, 80) : `att_${idx + 1}`,
            name: String(att.name || 'attachment').slice(0, 120),
            kind: String(att.kind || 'spec').slice(0, 24),
            ...(typeof att.sizeLabel === 'string' && att.sizeLabel.trim()
              ? { sizeLabel: att.sizeLabel.trim().slice(0, 32) }
              : {}),
            ...(att.truncated ? { truncated: true } : {}),
            ...(typeof att.omittedReason === 'string' && att.omittedReason.trim()
              ? { omittedReason: att.omittedReason.trim().slice(0, 120) }
              : {}),
          }))
        : [];

      const userRow = await db.insertAiHistory({
        project_id: project.id,
        user_id: params.userId,
        role: 'user',
        content: params.prompt.slice(0, 50000),
        provider_id: params.providerId,
        model_id: params.modelId,
        changed_files: [],
        pending_changes: null,
        attachments: safeAttachments,
        tokens_input: Math.max(0, Math.floor(params.tokensInput ?? 0)),
        tokens_output: 0,
        credits_used: 0,
        status: 'completed',
        error_message: null,
        error_code: null,
      });

      const failed = Boolean(params.errorMessage);
      const aborted = Boolean(params.aborted) && !failed;
      const assistantRow = await db.insertAiHistory({
        project_id: project.id,
        user_id: params.userId,
        role: 'assistant',
        content: (params.responseContent ?? '').slice(0, 50000),
        provider_id: params.providerId,
        model_id: params.modelId,
        changed_files:
          aborted || failed
            ? []
            : Array.isArray(params.changedFiles)
              ? params.changedFiles.slice(0, 100)
              : [],
        pending_changes: aborted || failed ? null : (params.pendingChanges ?? null),
        attachments: [],
        tokens_input: Math.max(0, Math.floor(params.tokensInput ?? 0)),
        tokens_output: Math.max(0, Math.floor(params.tokensOutput ?? 0)),
        credits_used: Math.max(0, Math.floor(params.creditsUsed ?? 0)),
        status: failed ? 'failed' : 'completed',
        error_message: params.errorMessage ? params.errorMessage.slice(0, 500) : null,
        error_code: failed
          ? params.errorCode
            ? params.errorCode.slice(0, 80)
            : 'PROVIDER_ERROR'
          : aborted
            ? 'STREAM_ABORTED'
            : null,
      });

      await logEvent({
        userId: params.userId,
        projectId: project.id,
        action: failed
          ? 'ai.generation_failed'
          : aborted
            ? 'ai.generation_interrupted'
            : 'ai.generation_completed',
        resourceType: 'ai_generation',
        resourceId: assistantRow.id,
        severity: failed ? 'warning' : 'info',
        metadata: {
          providerId: params.providerId,
          modelId: params.modelId,
          tokensInput: assistantRow.tokens_input,
          tokensOutput: assistantRow.tokens_output,
          creditsUsed: assistantRow.credits_used,
          aborted,
          attachmentsCount: safeAttachments.length,
          errorCode: assistantRow.error_code ?? null,
        },
      });

      return {
        userMessage: formatAiHistoryDto(userRow),
        assistantMessage: formatAiHistoryDto(assistantRow),
      };
    },

    async deleteAiHistory(
      projectIdRaw: string,
      userId: string,
      options?: { fromMessageId?: string }
    ): Promise<{
      projectId: string;
      deletedCount: number;
      remainingCount: number;
      truncatedFromMessageId: string | null;
    }> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      if (!db.deleteAiHistoryRows) {
        throw httpError(500, 'DATABASE_ERROR', 'AI history deletion is not supported by the active database adapter.');
      }

      const rawFromId =
        typeof options?.fromMessageId === 'string' && options.fromMessageId.trim()
          ? options.fromMessageId.trim()
          : undefined;

      if (rawFromId) {
        const targetId = assertValidUuid(rawFromId, 'fromMessageId');
        const existing = await db.getAiHistoryById(targetId);
        if (!existing) {
          throw httpError(404, 'AI_MESSAGE_NOT_FOUND', 'Target AI history message was not found.');
        }
        if (existing.user_id !== userId) {
          throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this AI history record.');
        }
        if (existing.project_id !== project.id) {
          throw httpError(
            404,
            'AI_MESSAGE_NOT_FOUND',
            'Target AI history message does not belong to this project.'
          );
        }

        const ordered = await db.listAiHistoryByProject(project.id, userId);
        const startIdx = ordered.findIndex((row) => row.id === targetId);
        if (startIdx === -1) {
          throw httpError(404, 'AI_MESSAGE_NOT_FOUND', 'Target AI history message was not found.');
        }

        const idsToDelete = ordered.slice(startIdx).map((row) => row.id);
        const deletedCount = await db.deleteAiHistoryRows(project.id, userId, idsToDelete);
        await logEvent({
          userId,
          projectId: project.id,
          action: 'ai.history_truncated',
          resourceType: 'ai_generation',
          resourceId: targetId,
          severity: 'info',
          metadata: { deletedCount, remainingCount: startIdx },
        });

        return {
          projectId: project.id,
          deletedCount,
          remainingCount: startIdx,
          truncatedFromMessageId: targetId,
        };
      }

      const deletedCount = await db.deleteAiHistoryRows(project.id, userId);
      await logEvent({
        userId,
        projectId: project.id,
        action: 'ai.history_cleared',
        resourceType: 'ai_generation',
        resourceId: project.id,
        severity: 'info',
        metadata: { deletedCount },
      });

      return {
        projectId: project.id,
        deletedCount,
        remainingCount: 0,
        truncatedFromMessageId: null,
      };
    },

    async updateAiMessageStatus(
      projectIdRaw: string,
      messageIdRaw: string,
      userId: string,
      body: { status?: unknown; changedFiles?: unknown }
    ): Promise<AiHistoryEntryDto> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const messageId = assertValidUuid(messageIdRaw, 'messageId');
      if (body.status !== 'applied' && body.status !== 'rejected') {
        throw httpError(400, 'INVALID_AI_STATUS', 'status must be "applied" or "rejected".');
      }

      const existing = await db.getAiHistoryById(messageId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError(404, 'AI_MESSAGE_NOT_FOUND', 'AI history entry not found for this project.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this AI history record.');
      }

      const nextPending =
        existing.pending_changes && typeof existing.pending_changes === 'object'
          ? { ...existing.pending_changes, status: body.status }
          : null;
      const nextChangedFiles = Array.isArray(body.changedFiles)
        ? body.changedFiles.filter((f): f is string => typeof f === 'string').slice(0, 100)
        : existing.changed_files ?? [];

      const updated = await db.updateAiHistory(existing.id, userId, {
        status: body.status,
        pending_changes: nextPending,
        changed_files: nextChangedFiles,
      });

      await logEvent({
        userId,
        projectId: project.id,
        action: body.status === 'applied' ? 'ai.changes_applied' : 'ai.changes_rejected',
        resourceType: 'ai_generation',
        resourceId: existing.id,
        severity: 'info',
        metadata: { changedFilesCount: nextChangedFiles.length },
      });

      return formatAiHistoryDto(updated);
    },

    // --- 2. Deployment History & Vercel Integration ---

    async getVercelIntegrationStatus(
      userId: string,
      projectId?: string
    ): Promise<VercelIntegrationStatusDto> {
      const creds = await resolveVercelCredentials(userId, projectId);
      return {
        configured: Boolean(creds.token),
        source: creds.source,
        projectId: creds.projectId,
        teamId: creds.teamId,
      };
    },

    async listDeployments(userId: string, projectIdRaw?: string): Promise<DeploymentRecordDto[]> {
      let filterProjectId: string | undefined;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const [rows, projectNames] = await Promise.all([
        db.listDeploymentsByUser(userId, filterProjectId),
        resolveProjectNameMap(userId),
      ]);
      return rows.map((row) =>
        formatDeploymentDto(row, projectNames.get(row.project_id) ?? 'Workspace Project')
      );
    },

    async getDeployment(deploymentIdRaw: string, userId: string): Promise<DeploymentRecordDto> {
      const deploymentId = assertValidUuid(deploymentIdRaw, 'deploymentId');
      const row = await db.getDeploymentById(deploymentId);
      if (!row) {
        throw httpError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment record not found.');
      }
      if (row.user_id !== userId) {
        await logEvent({
          userId,
          projectId: row.project_id,
          action: 'security.forbidden_deployment_access',
          resourceType: 'deployment',
          resourceId: row.id,
          severity: 'warning',
        });
        throw httpError(403, 'DEPLOYMENT_FORBIDDEN', 'Forbidden: you do not own this deployment.');
      }
      const project = await db.getProjectById(row.project_id);
      return formatDeploymentDto(row, project?.name ?? 'Workspace Project');
    },

    async createDeployment(
      userId: string,
      body: {
        projectId?: unknown;
        environment?: unknown;
        branch?: unknown;
        mode?: unknown;
        vercelProjectName?: unknown;
      }
    ): Promise<DeploymentRecordDto> {
      const project = await requireOwnedProject(
        typeof body.projectId === 'string' ? body.projectId : '',
        userId
      );
      const environment: 'Production' | 'Preview' =
        body.environment === 'Production' ? 'Production' : 'Preview';
      const branch =
        typeof body.branch === 'string' && body.branch.trim()
          ? body.branch.trim().slice(0, 80)
          : project.branch || 'main';
      const mode: 'vercel' | 'sandbox' = body.mode === 'vercel' ? 'vercel' : 'sandbox';

      const stamp = new Date().toISOString().slice(11, 19);

      if (mode === 'vercel') {
        const creds = await resolveVercelCredentials(userId, project.id);
        if (!creds.token) {
          throw httpError(
            503,
            'VERCEL_NOT_CONFIGURED',
            'Vercel deployment token is not configured. Add a Vercel token in Settings > API Vault or configure VERCEL_TOKEN on the server.'
          );
        }

        // Check monthly deployment quota only after verifying provider availability
        await assertAndRecordDeployment(userId);

        const files = await db.listFilesByProject(project.id, userId);
        if (files.length === 0) {
          throw httpError(400, 'EMPTY_PROJECT', 'Cannot deploy a project with zero files.');
        }

        const startMs = Date.now();
        const vercelName = (
          typeof body.vercelProjectName === 'string' && body.vercelProjectName.trim()
            ? body.vercelProjectName.trim()
            : project.slug || project.name
        )
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 52) || 'projectforge-app';

        const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : '';
        const endpoint = `https://api.vercel.com/v13/deployments${queryParams}`;

        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${creds.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: vercelName,
            ...(creds.projectId ? { project: creds.projectId } : {}),
            target: environment === 'Production' ? 'production' : undefined,
            files: files.map((f) => ({ file: f.path, data: f.content })),
            projectSettings: {
              framework:
                project.framework === 'Next.js App'
                  ? 'nextjs'
                  : project.framework === 'Node.js' || project.framework === 'Full-Stack API'
                    ? null
                    : 'vite',
            },
          }),
        });

        const payload = (await response.json().catch(() => ({}))) as {
          id?: string;
          url?: string;
          readyState?: string;
          error?: { message?: string; code?: string };
        };

        const durationMs = Date.now() - startMs;

        if (!response.ok || !payload.id) {
          const errMessage =
            payload.error?.message || `Vercel API rejected deployment (${response.status}).`;
          await db.insertDeployment({
            project_id: project.id,
            user_id: userId,
            environment,
            branch,
            commit_sha: null,
            provider: 'vercel',
            external_deployment_id: payload.id ?? null,
            status: 'Failed',
            duration_ms: durationMs,
            deploy_url: null,
            logs: [
              `[${stamp}] Triggered live Vercel ${environment} deployment (${vercelName})`,
              `[${stamp}] ERROR: ${errMessage}`,
            ],
            finished_at: new Date().toISOString(),
          });
          await logEvent({
            userId,
            projectId: project.id,
            action: 'deployment.vercel_failed',
            resourceType: 'deployment',
            severity: 'warning',
            metadata: { environment, error: errMessage },
          });
          throw httpError(502, 'VERCEL_API_ERROR', errMessage);
        }

        const mappedStatus = mapVercelReadyState(payload.readyState);
        const deployUrl = payload.url
          ? payload.url.startsWith('http')
            ? payload.url
            : `https://${payload.url}`
          : '';
        const isTerminal =
          mappedStatus === 'Live' || mappedStatus === 'Failed' || mappedStatus === 'Canceled';

        const saved = await db.insertDeployment({
          project_id: project.id,
          user_id: userId,
          environment,
          branch,
          commit_sha: payload.id.slice(0, 9),
          provider: 'vercel',
          external_deployment_id: payload.id,
          status: mappedStatus,
          duration_ms: durationMs,
          deploy_url: deployUrl || null,
          logs: [
            `[${stamp}] Submitted ${files.length} workspace file(s) to Vercel (${vercelName})`,
            `[${stamp}] Vercel Deployment ID: ${payload.id}`,
            `[${stamp}] Initial state: ${payload.readyState || 'QUEUED'}`,
            ...(deployUrl ? [`[${stamp}] Assigned deployment URL: ${deployUrl}`] : []),
          ],
          finished_at: isTerminal ? new Date().toISOString() : null,
        });

        await db.updateProjectStatus(
          project.id,
          userId,
          mappedStatus === 'Live' ? 'Deployed' : 'Building'
        );

        await logEvent({
          userId,
          projectId: project.id,
          action: 'deployment.vercel_triggered',
          resourceType: 'deployment',
          resourceId: saved.id,
          severity: 'info',
          metadata: {
            environment,
            branch,
            externalDeploymentId: payload.id,
            status: mappedStatus,
          },
        });

        return formatDeploymentDto(saved, project.name);
      }

      // Sandbox preview manifest (honestly marked as non-live sandbox record, never faked as Live)
      await assertAndRecordDeployment(userId);
      const files = await db.listFilesByProject(project.id, userId);
      const commitSha = crypto.randomBytes(4).toString('hex').slice(0, 7);
      const saved = await db.insertDeployment({
        project_id: project.id,
        user_id: userId,
        environment,
        branch,
        commit_sha: commitSha,
        provider: 'sandbox',
        external_deployment_id: null,
        status: 'Queued',
        duration_ms: 0,
        deploy_url: project.preview_url || null,
        logs: [
          `[${stamp}] Staged ${environment.toLowerCase()} sandbox manifest for ${project.name}`,
          `[${stamp}] Verified ${files.length} workspace file(s) on branch ${branch} (${commitSha})`,
          `[${stamp}] Sandbox manifest only — not deployed to a live host. Add a Vercel token in Settings > API Vault to deploy live.`,
        ],
        finished_at: null,
      });

      await logEvent({
        userId,
        projectId: project.id,
        action: 'deployment.sandbox_queued',
        resourceType: 'deployment',
        resourceId: saved.id,
        severity: 'info',
        metadata: { environment, branch, fileCount: files.length },
      });

      return formatDeploymentDto(saved, project.name);
    },

    async syncDeploymentStatus(deploymentIdRaw: string, userId: string): Promise<DeploymentRecordDto> {
      const deploymentId = assertValidUuid(deploymentIdRaw, 'deploymentId');
      const existing = await db.getDeploymentById(deploymentId);
      if (!existing) {
        throw httpError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment record not found.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'DEPLOYMENT_FORBIDDEN', 'Forbidden: you do not own this deployment.');
      }
      if (existing.provider !== 'vercel' || !existing.external_deployment_id) {
        throw httpError(
          400,
          'DEPLOYMENT_NOT_SYNCABLE',
          'Only Vercel deployments with an external deployment ID can be synced.'
        );
      }

      const creds = await resolveVercelCredentials(userId, existing.project_id);
      if (!creds.token) {
        throw httpError(
          503,
          'VERCEL_NOT_CONFIGURED',
          'Vercel token is required to sync deployment status.'
        );
      }

      const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : '';
      const response = await fetchImpl(
        `https://api.vercel.com/v13/deployments/${encodeURIComponent(existing.external_deployment_id)}${queryParams}`,
        {
          headers: { Authorization: `Bearer ${creds.token}` },
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        readyState?: string;
        url?: string;
        createdAt?: number;
        ready?: number;
        error?: { message?: string };
      };
      if (!response.ok) {
        throw httpError(
          502,
          'VERCEL_API_ERROR',
          payload.error?.message || `Failed to query Vercel deployment (${response.status}).`
        );
      }

      const nextStatus = mapVercelReadyState(payload.readyState);
      const nextUrl = payload.url
        ? payload.url.startsWith('http')
          ? payload.url
          : `https://${payload.url}`
        : existing.deploy_url;
      const durationMs =
        typeof payload.ready === 'number' && typeof payload.createdAt === 'number'
          ? Math.max(0, payload.ready - payload.createdAt)
          : existing.duration_ms;
      const stamp = new Date().toISOString().slice(11, 19);
      const nextLogs = [
        ...(Array.isArray(existing.logs) ? existing.logs : []),
        `[${stamp}] Synced Vercel status: ${payload.readyState || nextStatus}`,
      ];
      const isTerminal =
        nextStatus === 'Live' || nextStatus === 'Failed' || nextStatus === 'Canceled';

      const updated = await db.updateDeployment(existing.id, userId, {
        status: nextStatus,
        deploy_url: nextUrl,
        duration_ms: durationMs,
        logs: nextLogs.slice(-100),
        finished_at: isTerminal ? existing.finished_at ?? new Date().toISOString() : null,
      });

      if (nextStatus === 'Live') {
        await db.updateProjectStatus(existing.project_id, userId, 'Deployed');
      }

      await logEvent({
        userId,
        projectId: existing.project_id,
        action: 'deployment.status_synced',
        resourceType: 'deployment',
        resourceId: existing.id,
        metadata: { status: nextStatus },
      });

      const project = await db.getProjectById(existing.project_id);
      return formatDeploymentDto(updated, project?.name ?? 'Workspace Project');
    },

    // --- 3. Encrypted Environment Variables ---

    async listEnvVars(userId: string, projectIdRaw?: string): Promise<EnvVarDto[]> {
      let filterProjectId: string | undefined;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const [rows, projectNames] = await Promise.all([
        db.listEnvVarsByUser(userId, filterProjectId),
        resolveProjectNameMap(userId),
      ]);
      return rows.map((r) => formatEnvVarDto(r, projectNames.get(r.project_id) ?? 'Workspace Project'));
    },

    async upsertEnvVar(
      projectIdRaw: string,
      userId: string,
      body: { key?: unknown; value?: unknown; environment?: unknown; isSecret?: unknown }
    ): Promise<EnvVarDto> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const key = validateEnvKey(body.key);
      const plaintext = validateEnvValue(body.value);
      const environment = validateEnvEnvironment(body.environment);
      const isSecret = body.isSecret === undefined ? true : Boolean(body.isSecret);

      const aad = `env_var:${userId}:${project.id}`;
      const encryptedValue = encryptSecret(plaintext, aad);
      const valueHint = maskSecret(plaintext) || '••••••';

      const saved = await db.upsertEnvVar({
        project_id: project.id,
        user_id: userId,
        key,
        encrypted_value: encryptedValue,
        value_hint: valueHint,
        environment,
        is_secret: isSecret,
      });

      await logEvent({
        userId,
        projectId: project.id,
        action: 'env_var.saved',
        resourceType: 'project_env_var',
        resourceId: saved.id,
        metadata: { key, environment, isSecret },
      });

      return formatEnvVarDto(saved, project.name);
    },

    async updateEnvVar(
      projectIdRaw: string,
      envVarIdRaw: string,
      userId: string,
      body: { value?: unknown; environment?: unknown; isSecret?: unknown }
    ): Promise<EnvVarDto> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const envVarId = assertValidUuid(envVarIdRaw, 'envVarId');
      const existing = await db.getEnvVarById(envVarId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError(404, 'ENV_VAR_NOT_FOUND', 'Environment variable not found.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this environment variable.');
      }

      const patch: Parameters<PlatformOpsDbAdapter['updateEnvVar']>[2] = {};
      if (body.value !== undefined && body.value !== '') {
        const plaintext = validateEnvValue(body.value);
        const aad = `env_var:${userId}:${project.id}`;
        patch.encrypted_value = encryptSecret(plaintext, aad);
        patch.value_hint = maskSecret(plaintext) || '••••••';
      }
      if (body.environment !== undefined) {
        patch.environment = validateEnvEnvironment(body.environment);
      }
      if (body.isSecret !== undefined) {
        patch.is_secret = Boolean(body.isSecret);
      }

      if (Object.keys(patch).length === 0) {
        throw httpError(400, 'EMPTY_UPDATE', 'Provide a new value, environment, or isSecret flag.');
      }

      const updated = await db.updateEnvVar(existing.id, userId, patch);

      await logEvent({
        userId,
        projectId: project.id,
        action: 'env_var.updated',
        resourceType: 'project_env_var',
        resourceId: existing.id,
        metadata: {
          key: existing.key,
          environment: updated.environment,
          rotatedSecret: Boolean(patch.encrypted_value),
        },
      });

      return formatEnvVarDto(updated, project.name);
    },

    async deleteEnvVar(
      projectIdRaw: string,
      envVarIdRaw: string,
      userId: string
    ): Promise<{ ok: true; deletedId: string }> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const envVarId = assertValidUuid(envVarIdRaw, 'envVarId');
      const existing = await db.getEnvVarById(envVarId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError(404, 'ENV_VAR_NOT_FOUND', 'Environment variable not found.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this environment variable.');
      }

      await db.deleteEnvVar(existing.id, userId);

      await logEvent({
        userId,
        projectId: project.id,
        action: 'env_var.deleted',
        resourceType: 'project_env_var',
        resourceId: existing.id,
        metadata: { key: existing.key, environment: existing.environment },
      });

      return { ok: true, deletedId: existing.id };
    },

    // --- 4. Custom Domains ---

    async listDomains(userId: string, projectIdRaw?: string): Promise<DomainDto[]> {
      let filterProjectId: string | undefined;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const [rows, projectNames] = await Promise.all([
        db.listDomainsByUser(userId, filterProjectId),
        resolveProjectNameMap(userId),
      ]);
      return rows.map((r) => formatDomainDto(r, projectNames.get(r.project_id) ?? 'Workspace Project'));
    },

    async addDomain(
      projectIdRaw: string,
      userId: string,
      body: { domain?: unknown; target?: unknown; configureWithVercel?: unknown }
    ): Promise<DomainDto> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const cleanDomain = validateDomainHostname(body.domain);

      const existing = await db.getDomainByName(cleanDomain);
      if (existing) {
        throw httpError(409, 'DOMAIN_CONFLICT', `Domain "${cleanDomain}" is already registered.`);
      }

      const target =
        typeof body.target === 'string' && body.target.trim()
          ? body.target.trim().slice(0, 253)
          : 'cname.vercel-dns.com';
      const configureWithVercel = Boolean(body.configureWithVercel);

      let sslStatus: 'Verified' | 'Pending DNS' | 'Failed' = 'Pending DNS';
      let verificationRecord: Record<string, unknown> = {
        mode: 'local_record',
        vercelConfigured: false,
        note: 'Saved locally in Supabase. DNS routing and TLS certificates are not provisioned until Vercel integration is configured.',
        recommendedCname: target,
      };

      if (configureWithVercel) {
        const creds = await resolveVercelCredentials(userId, project.id);
        if (!creds.token || !creds.projectId) {
          throw httpError(
            503,
            'VERCEL_NOT_CONFIGURED',
            'Both a Vercel token and a Vercel Project ID (vercelProjectId metadata or VERCEL_PROJECT_ID) are required to attach a domain to Vercel.'
          );
        }

        const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : '';
        const response = await fetchImpl(
          `https://api.vercel.com/v10/projects/${encodeURIComponent(creds.projectId)}/domains${queryParams}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${creds.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ name: cleanDomain }),
          }
        );

        const payload = (await response.json().catch(() => ({}))) as {
          verified?: boolean;
          verification?: unknown[];
          error?: { message?: string };
        };

        if (!response.ok) {
          throw httpError(
            502,
            'VERCEL_API_ERROR',
            payload.error?.message || `Vercel rejected domain attachment (${response.status}).`
          );
        }

        sslStatus = payload.verified ? 'Verified' : 'Pending DNS';
        verificationRecord = {
          mode: 'vercel',
          vercelConfigured: true,
          vercelProjectId: creds.projectId,
          verified: Boolean(payload.verified),
          verification: Array.isArray(payload.verification) ? payload.verification : [],
          note: payload.verified
            ? 'Verified and TLS-provisioned on Vercel.'
            : 'Registered on Vercel; complete DNS TXT/CNAME records to issue TLS.',
        };
      }

      const saved = await db.insertDomain({
        project_id: project.id,
        user_id: userId,
        domain: cleanDomain,
        ssl_status: sslStatus,
        target,
        verification_record: verificationRecord,
      });

      await logEvent({
        userId,
        projectId: project.id,
        action: 'domain.added',
        resourceType: 'project_domain',
        resourceId: saved.id,
        metadata: { domain: cleanDomain, sslStatus, configureWithVercel },
      });

      return formatDomainDto(saved, project.name);
    },

    async verifyDomain(
      projectIdRaw: string,
      domainIdRaw: string,
      userId: string
    ): Promise<DomainDto> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const domainId = assertValidUuid(domainIdRaw, 'domainId');
      const existing = await db.getDomainById(domainId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError(404, 'DOMAIN_NOT_FOUND', 'Domain record not found.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this domain.');
      }

      const creds = await resolveVercelCredentials(userId, project.id);
      const storedVercelProjectId =
        existing.verification_record &&
        typeof (existing.verification_record as { vercelProjectId?: unknown }).vercelProjectId === 'string'
          ? String((existing.verification_record as { vercelProjectId: string }).vercelProjectId)
          : null;
      const targetProjectId = storedVercelProjectId || creds.projectId;

      if (!creds.token || !targetProjectId) {
        const updated = await db.updateDomain(existing.id, userId, {
          ssl_status: 'Pending DNS',
          verification_record: {
            ...(existing.verification_record ?? {}),
            mode: 'local_record',
            vercelConfigured: false,
            checkedAt: new Date().toISOString(),
            note: 'Local domain record only. Configure a Vercel token and Vercel Project ID to run live DNS/TLS verification.',
          },
        });

        await logEvent({
          userId,
          projectId: project.id,
          action: 'domain.verification_checked_local',
          resourceType: 'project_domain',
          resourceId: existing.id,
          metadata: { domain: existing.domain, vercelConfigured: false },
        });

        return formatDomainDto(updated, project.name);
      }

      const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : '';
      const response = await fetchImpl(
        `https://api.vercel.com/v10/projects/${encodeURIComponent(targetProjectId)}/domains/${encodeURIComponent(existing.domain)}/verify${queryParams}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${creds.token}` },
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        verified?: boolean;
        verification?: unknown[];
        error?: { message?: string };
      };

      if (!response.ok) {
        throw httpError(
          502,
          'VERCEL_API_ERROR',
          payload.error?.message || `Vercel verification check failed (${response.status}).`
        );
      }

      const nextStatus: 'Verified' | 'Pending DNS' = payload.verified ? 'Verified' : 'Pending DNS';
      const updated = await db.updateDomain(existing.id, userId, {
        ssl_status: nextStatus,
        verification_record: {
          mode: 'vercel',
          vercelConfigured: true,
          vercelProjectId: targetProjectId,
          verified: Boolean(payload.verified),
          verification: Array.isArray(payload.verification) ? payload.verification : [],
          checkedAt: new Date().toISOString(),
          note: payload.verified
            ? 'DNS verified and TLS active on Vercel.'
            : 'Pending DNS propagation on Vercel.',
        },
      });

      await logEvent({
        userId,
        projectId: project.id,
        action: payload.verified ? 'domain.verified' : 'domain.verification_pending',
        resourceType: 'project_domain',
        resourceId: existing.id,
        metadata: { domain: existing.domain, verified: Boolean(payload.verified) },
      });

      return formatDomainDto(updated, project.name);
    },

    async deleteDomain(
      projectIdRaw: string,
      domainIdRaw: string,
      userId: string
    ): Promise<{ ok: true; deletedId: string }> {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const domainId = assertValidUuid(domainIdRaw, 'domainId');
      const existing = await db.getDomainById(domainId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError(404, 'DOMAIN_NOT_FOUND', 'Domain record not found.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this domain.');
      }

      await db.deleteDomain(existing.id, userId);

      await logEvent({
        userId,
        projectId: project.id,
        action: 'domain.deleted',
        resourceType: 'project_domain',
        resourceId: existing.id,
        metadata: { domain: existing.domain },
      });

      return { ok: true, deletedId: existing.id };
    },

    // --- 5. Encrypted API Configurations ---

    async listApiConfigurations(
      userId: string,
      projectIdRaw?: string
    ): Promise<ApiConfigurationDto[]> {
      let filterProjectId: string | undefined;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const rows = await db.listApiConfigurationsByUser(userId, filterProjectId);
      return rows.map(formatApiConfigurationDto);
    },

    async upsertApiConfiguration(
      userId: string,
      body: {
        projectId?: unknown;
        provider?: unknown;
        configName?: unknown;
        secret?: unknown;
        publicMetadata?: unknown;
        isActive?: unknown;
      }
    ): Promise<ApiConfigurationDto> {
      const provider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
      if (!ALLOWED_API_PROVIDERS.has(provider)) {
        throw httpError(
          400,
          'INVALID_PROVIDER',
          `Unsupported provider "${provider}". Allowed providers: ${Array.from(ALLOWED_API_PROVIDERS).join(', ')}.`
        );
      }

      const configName =
        typeof body.configName === 'string' && body.configName.trim()
          ? body.configName.trim().slice(0, 80)
          : `${provider}-default`;

      let projectId: string | null = null;
      if (typeof body.projectId === 'string' && body.projectId.trim()) {
        const owned = await requireOwnedProject(body.projectId, userId);
        projectId = owned.id;
      }

      const publicMetadata = sanitizePublicMetadata(body.publicMetadata);
      const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

      const secretRaw =
        typeof body.secret === 'string' && body.secret.trim().length > 0
          ? body.secret.trim()
          : null;
      if (secretRaw && secretRaw.length > 8192) {
        throw httpError(400, 'SECRET_TOO_LONG', 'Credential secret exceeds maximum length.');
      }

      const existing = await db.findApiConfigurationByKey({
        userId,
        projectId,
        provider,
        configName,
      });

      if (!existing && !secretRaw) {
        throw httpError(400, 'SECRET_REQUIRED', 'A credential secret or token is required.');
      }

      let encryptedSecret = existing?.encrypted_secret ?? null;
      let keyLast4 = existing?.key_last4 ?? null;
      if (secretRaw) {
        encryptedSecret = encryptSecret(secretRaw, `api_key:${userId}:${provider}`);
        keyLast4 = getSecretLast4(secretRaw);
      }

      const saved = existing
        ? await db.updateApiConfiguration(existing.id, userId, {
            encrypted_secret: encryptedSecret,
            key_last4: keyLast4,
            public_metadata: { ...(existing.public_metadata ?? {}), ...publicMetadata },
            is_active: isActive,
            last_verified_at: secretRaw ? new Date().toISOString() : existing.last_verified_at,
          })
        : await db.insertApiConfiguration({
            user_id: userId,
            project_id: projectId,
            provider,
            config_name: configName,
            encrypted_secret: encryptedSecret,
            key_last4: keyLast4,
            public_metadata: publicMetadata,
            is_active: isActive,
            last_verified_at: secretRaw ? new Date().toISOString() : null,
          });

      await logEvent({
        userId,
        projectId,
        action: 'api_config.saved',
        resourceType: 'api_configuration',
        resourceId: saved.id,
        metadata: {
          provider,
          configName,
          hasSecret: Boolean(saved.encrypted_secret),
          isActive: saved.is_active,
        },
      });

      return formatApiConfigurationDto(saved);
    },

    async updateApiConfiguration(
      configIdRaw: string,
      userId: string,
      body: {
        configName?: unknown;
        secret?: unknown;
        publicMetadata?: unknown;
        isActive?: unknown;
      }
    ): Promise<ApiConfigurationDto> {
      const configId = assertValidUuid(configIdRaw, 'configId');
      const existing = await db.getApiConfigurationById(configId);
      if (!existing) {
        throw httpError(404, 'API_CONFIG_NOT_FOUND', 'API configuration not found.');
      }
      if (existing.user_id !== userId) {
        await logEvent({
          userId,
          projectId: existing.project_id,
          action: 'security.forbidden_api_config_access',
          resourceType: 'api_configuration',
          resourceId: existing.id,
          severity: 'warning',
        });
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this API configuration.');
      }

      const patch: Parameters<PlatformOpsDbAdapter['updateApiConfiguration']>[2] = {};
      if (typeof body.configName === 'string' && body.configName.trim()) {
        patch.config_name = body.configName.trim().slice(0, 80);
      }
      if (typeof body.secret === 'string' && body.secret.trim()) {
        const clean = body.secret.trim();
        patch.encrypted_secret = encryptSecret(clean, `api_key:${userId}:${existing.provider}`);
        patch.key_last4 = getSecretLast4(clean);
        patch.last_verified_at = new Date().toISOString();
      }
      if (body.publicMetadata !== undefined) {
        patch.public_metadata = sanitizePublicMetadata(body.publicMetadata);
      }
      if (typeof body.isActive === 'boolean') {
        patch.is_active = body.isActive;
      }

      if (Object.keys(patch).length === 0) {
        throw httpError(400, 'EMPTY_UPDATE', 'No valid configuration fields provided to update.');
      }

      const updated = await db.updateApiConfiguration(existing.id, userId, patch);

      await logEvent({
        userId,
        projectId: existing.project_id,
        action: 'api_config.updated',
        resourceType: 'api_configuration',
        resourceId: existing.id,
        metadata: {
          provider: existing.provider,
          configName: updated.config_name,
          rotatedSecret: Boolean(patch.encrypted_secret),
          isActive: updated.is_active,
        },
      });

      return formatApiConfigurationDto(updated);
    },

    async deleteApiConfiguration(
      configIdRaw: string,
      userId: string
    ): Promise<{ ok: true; deletedId: string }> {
      const configId = assertValidUuid(configIdRaw, 'configId');
      const existing = await db.getApiConfigurationById(configId);
      if (!existing) {
        throw httpError(404, 'API_CONFIG_NOT_FOUND', 'API configuration not found.');
      }
      if (existing.user_id !== userId) {
        throw httpError(403, 'FORBIDDEN', 'Forbidden: you do not own this API configuration.');
      }

      await db.deleteApiConfiguration(existing.id, userId);

      await logEvent({
        userId,
        projectId: existing.project_id,
        action: 'api_config.deleted',
        resourceType: 'api_configuration',
        resourceId: existing.id,
        metadata: { provider: existing.provider, configName: existing.config_name },
      });

      return { ok: true, deletedId: existing.id };
    },

    // --- 6. Read-Only User Activity Logs ---

    async listActivityLogs(
      userId: string,
      query?: { projectId?: unknown; severity?: unknown; limit?: unknown }
    ): Promise<ActivityLogDto[]> {
      let projectId: string | undefined;
      if (typeof query?.projectId === 'string' && query.projectId.trim()) {
        if (!isValidUuid(query.projectId)) {
          throw httpError(400, 'INVALID_PROJECT_ID', 'Invalid projectId filter.');
        }
        const owned = await requireOwnedProject(query.projectId, userId);
        projectId = owned.id;
      }

      let severity: 'info' | 'warning' | 'critical' | undefined;
      if (typeof query?.severity === 'string' && query.severity.trim()) {
        if (
          query.severity !== 'info' &&
          query.severity !== 'warning' &&
          query.severity !== 'critical'
        ) {
          throw httpError(400, 'INVALID_SEVERITY', 'severity must be info, warning, or critical.');
        }
        severity = query.severity;
      }

      const rawLimit = Number(query?.limit ?? 50);
      const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.floor(rawLimit))) : 50;

      const [rows, projectNames] = await Promise.all([
        db.listActivityLogsByUser(userId, { projectId, severity, limit }),
        resolveProjectNameMap(userId),
      ]);

      return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        projectId: row.project_id,
        projectName: row.project_id ? (projectNames.get(row.project_id) ?? null) : null,
        action: row.action,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        severity: row.severity,
        ipAddress: row.ip_address,
        metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
        createdAt: row.created_at,
      }));
    },

    isEncryptionConfigured: isEncryptionConfigured(),
  };
}

export type PlatformOpsService = ReturnType<typeof createPlatformOpsService>;
