export type AppRoute =
  | { name: 'landing' }
  | { name: 'login' }
  | { name: 'register' }
  | { name: 'dashboard' }
  | { name: 'projects' }
  | { name: 'builder'; projectId: string }
  | { name: 'templates' }
  | { name: 'database' }
  | { name: 'github' }
  | { name: 'deployments' }
  | { name: 'settings' };

export type AIProviderId = 'gemini' | 'openai' | 'anthropic';

export type AIModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite'
  | 'gpt-4.1'
  | 'gpt-4.1-mini'
  | 'claude-sonnet-4-20250514'
  | 'claude-3-7-sonnet-latest'
  | string;

export interface AIModelOption {
  id: AIModelId;
  name: string;
  provider: AIProviderId;
  providerLabel: string;
  description: string;
  contextWindow: string;
  envVarName: string;
  configured: boolean;
  optional?: boolean;
  isDefault?: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarUrl: string;
  plan: 'Starter' | 'Pro' | 'Team';
}

export type FileLanguage =
  | 'typescript'
  | 'tsx'
  | 'javascript'
  | 'css'
  | 'json'
  | 'sql'
  | 'markdown'
  | 'html';

export interface ProjectFile {
  id: string;
  name: string;
  path: string;
  folder: string;
  language: FileLanguage;
  content: string;
  savedContent?: string;
  modified: boolean;
  updatedAt: string;
}

export interface FileOperationProposal {
  action: 'upsert' | 'delete';
  path: string;
  language?: FileLanguage;
  content?: string;
}

export interface PendingChangeSet {
  mode: 'create' | 'edit';
  summary: string;
  operations: FileOperationProposal[];
  status: 'pending' | 'applied' | 'rejected';
}

export interface ChatAttachment {
  id: string;
  name: string;
  sizeLabel: string;
  kind: 'schema' | 'image' | 'spec';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  modelId?: AIModelId;
  changedFiles?: string[];
  attachments?: ChatAttachment[];
  isStreaming?: boolean;
  error?: string;
  errorCode?: string;
  envVarHint?: string;
  pendingChanges?: PendingChangeSet;
}

export interface ProjectVersion {
  id: string;
  label: string;
  summary: string;
  createdAt: string;
  modifiedFiles: string[];
  filesSnapshot: ProjectFile[];
}

export type ProjectFramework =
  | 'React + Vite'
  | 'Vite'
  | 'Next.js App'
  | 'Node.js'
  | 'Full-Stack API'
  | 'Analytics UI';
export type ProjectStatus = 'Draft' | 'Building' | 'Ready' | 'Deployed';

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
  optional?: boolean;
}

export interface CloudWorkspaceSession {
  workspaceId: string;
  projectId: string;
  providerId: CloudProviderId;
  sandboxId: string;
  status: CloudWorkspaceStatus;
  previewUrl: string | null;
  framework: string;
  startedAt: string;
  error?: string;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  framework: ProjectFramework;
  status: ProjectStatus;
  updatedAt: string;
  previewUrl: string;
  branch: string;
  repoName: string;
  files: ProjectFile[];
  folders: string[];
  messages: ChatMessage[];
  versions: ProjectVersion[];
  previewVariant: 'ledger' | 'commerce' | 'telemetry' | 'custom';
}

export type DatabaseProviderId = 'supabase' | 'postgresql' | 'neon';

export type DatabaseScopeType = 'platform' | 'project';

export interface DatabaseColumn {
  name: string;
  type: string;
  nullable: boolean;
  isPrimary?: boolean;
  unique?: boolean;
  defaultValue?: string;
  referencesTable?: string;
  referencesColumn?: string;
  onDelete?: 'CASCADE' | 'SET NULL' | 'RESTRICT';
}

export interface DatabaseTable {
  id: string;
  name: string;
  schema: string;
  rowCount: number;
  sizeLabel: string;
  rlsEnabled: boolean;
  columns: DatabaseColumn[];
  rows: Record<string, string | number | boolean | null>[];
}

export interface DatabaseMigration {
  id: string;
  name: string;
  description: string;
  sql: string;
  status: 'draft' | 'applied' | 'rejected';
  isDestructive: boolean;
  destructiveStatements: string[];
  createdAt: string;
  appliedAt?: string;
  generatedBy: 'ai' | 'visual' | 'sql';
}

export interface SqlQueryHistoryItem {
  id: string;
  sql: string;
  executedAt: string;
  durationMs: number;
  status: 'executed' | 'not_connected' | 'error';
  rowCount?: number;
  note: string;
}

export interface DatabaseActivityEvent {
  id: string;
  actor: string;
  action: string;
  target: string;
  status: 'Live' | 'Draft' | 'Blocked';
  timestamp: string;
}

export interface ProjectDatabaseInstance {
  id: string;
  scope: DatabaseScopeType;
  projectId?: string;
  name: string;
  schemaName: string;
  provider: DatabaseProviderId;
  region: string;
  createdAt: string;
  tables: DatabaseTable[];
  migrations: DatabaseMigration[];
  queryHistory: SqlQueryHistoryItem[];
  activityLog: DatabaseActivityEvent[];
}

export interface SupabaseConnectionStatus {
  provider: DatabaseProviderId;
  connected: boolean;
  sqlConnected: boolean;
  urlConfigured: boolean;
  anonKeyConfigured: boolean;
  serviceRoleConfigured: boolean;
  dbUrlConfigured: boolean;
  projectRef: string | null;
  databaseSizeBytes: number | null;
  databaseSizeLabel: string;
  latencyMs: number | null;
  error?: string;
}

export interface AuthProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  usersCount: number;
  note: string;
  clientId?: string;
  redirectUri?: string;
}

export interface PasswordPolicyConfig {
  minLength: number;
  requireUppercase: boolean;
  requireNumber: boolean;
  requireSymbol: boolean;
}

export interface DatabaseUserRecord {
  id: string;
  email: string;
  provider: string;
  createdAt: string;
  lastSignIn: string;
  status: 'Verified' | 'Pending';
}

export interface StorageBucket {
  id: string;
  name: string;
  visibility: 'Public' | 'Private';
  objectCount: number;
  sizeLabel: string;
  allowedMime: string;
  maxFileSizeMb?: number;
}

export interface StorageFileItem {
  name: string;
  id?: string;
  sizeBytes: number;
  mimeType: string;
  updatedAt: string;
  publicUrl?: string | null;
}

export interface ApiUsageStat {
  endpoint: string;
  method: string;
  requests: number;
  errors: number;
  avgLatencyMs: number;
  lastCalledAt: string;
}

export interface GitHubBranch {
  name: string;
  isDefault: boolean;
  ahead: number;
  behind: number;
  lastCommitAt: string;
}

export interface GitHubCommit {
  sha: string;
  message: string;
  author: string;
  timestamp: string;
  branch: string;
  filesChanged: number;
}

export interface GitHubRepo {
  id: string;
  fullName: string;
  visibility: 'Private' | 'Public';
  defaultBranch: string;
  language: string;
  updatedAt: string;
  linkedProjectId?: string;
  branches: GitHubBranch[];
  commits: GitHubCommit[];
}

export interface DeploymentRecord {
  id: string;
  projectId: string;
  projectName: string;
  environment: 'Production' | 'Preview';
  branch: string;
  commitSha: string;
  status: 'Live' | 'Failed' | 'Queued';
  duration: string;
  url: string;
  createdAt: string;
  logs: string[];
}

export interface EnvVariable {
  id: string;
  key: string;
  value: string;
  environment: 'Production' | 'Preview' | 'All';
  updatedAt: string;
}

export interface DomainRecord {
  id: string;
  domain: string;
  projectName: string;
  sslStatus: 'Verified' | 'Pending DNS';
  target: string;
}

export interface TemplateItem {
  id: string;
  name: string;
  category: string;
  framework: ProjectFramework;
  description: string;
  imageUrl: string;
  previewVariant: 'ledger' | 'commerce' | 'telemetry';
  estimatedSetup: string;
}
