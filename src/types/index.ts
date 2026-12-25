export type AppRoute =
  | { name: 'landing' }
  | { name: 'login' }
  | { name: 'register' }
  | { name: 'dashboard' }
  | { name: 'projects' }
  | { name: 'ai-builder'; projectId?: string }
  | { name: 'code-editor'; projectId?: string; showTerminal?: boolean }
  | { name: 'live-preview'; projectId?: string }
  | { name: 'builder'; projectId: string; focusPanel?: 'ai' | 'code' | 'preview' | 'terminal' }
  | { name: 'templates' }
  | { name: 'database' }
  | { name: 'github' }
  | { name: 'integrations' }
  | { name: 'deployments'; initialTab?: 'history' | 'logs' | 'env' | 'domains' }
  | { name: 'pricing' }
  | { name: 'billing' }
  | { name: 'admin' }
  | { name: 'settings' };

export type AIProviderId = 'gemini' | 'openai' | 'anthropic';

export type AIMode = 'ask' | 'edit' | 'scaffold';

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

export interface WorkspaceUiPreferences {
  themeMode?: 'dark-red' | 'obsidian' | 'crimson-noir';
  accentColor?: string;
  editorFont?: string;
  tabSize?: number;
  density?: 'Compact' | 'Comfortable';
  [key: string]: unknown;
}

export interface ProjectSettingsConfig {
  id?: string;
  projectId: string | null;
  defaultModelId: AIModelId;
  aiTemperature: number;
  customSystemPrompt: string;
  buildCommand: string;
  outputDirectory: string;
  editorPreferences: {
    editorFont?: string;
    tabSize?: number;
    wordWrap?: boolean;
    [key: string]: unknown;
  };
  updatedAt?: string;
}

export interface LocalMigrationCandidate {
  localId: string;
  name: string;
  description: string;
  framework: ProjectFramework;
  fileCount: number;
  updatedAt: string;
  previewVariant: 'ledger' | 'commerce' | 'telemetry' | 'custom';
  alreadyImported: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  organization?: string;
  avatarUrl: string;
  plan: 'Starter' | 'Pro' | 'Team';
  uiPreferences?: WorkspaceUiPreferences;
  importedLocalProjects?: Record<string, { projectId: string; importedAt: string }>;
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
  kind: 'schema' | 'image' | 'spec' | 'code' | 'text';
  mimeType?: string;
  truncated?: boolean;
  omittedReason?: string;
}

export interface ComposerAttachment extends ChatAttachment {
  content: string;
}

export interface ChatMessageUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  creditsUsed: number;
  source: 'provider' | 'estimated';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  providerId?: AIProviderId | string;
  modelId?: AIModelId;
  mode?: AIMode;
  changedFiles?: string[];
  attachments?: ChatAttachment[];
  isStreaming?: boolean;
  aborted?: boolean;
  status?: string;
  error?: string;
  errorCode?: string;
  envVarHint?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  rateLimitResetAt?: number;
  tokensInput?: number;
  tokensOutput?: number;
  creditsUsed?: number;
  usage?: ChatMessageUsage;
  pendingChanges?: PendingChangeSet;
}

export interface AiHistoryEntryDto {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  content: string;
  providerId?: string;
  modelId?: string;
  changedFiles?: string[];
  pendingChanges?: PendingChangeSet | null;
  attachments?: ChatAttachment[];
  tokensInput?: number;
  tokensOutput?: number;
  creditsUsed?: number;
  status?: string;
  aborted?: boolean;
  errorMessage?: string;
  errorCode?: string;
  timestamp: string;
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

export interface ProjectGitHubLink {
  fullName: string;
  owner: string;
  repo: string;
  branch: string;
  lastSyncedCommitSha?: string;
  lastSyncedAt?: string;
  syncedFileShas?: Record<string, string>;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  framework: ProjectFramework;
  status: ProjectStatus;
  updatedAt: string;
  updatedAtIso?: string;
  previewUrl: string;
  branch: string;
  repoName: string;
  githubLink?: ProjectGitHubLink;
  files: ProjectFile[];
  folders: string[];
  messages: ChatMessage[];
  versions: ProjectVersion[];
  previewVariant: 'ledger' | 'commerce' | 'telemetry' | 'custom';
  settings?: ProjectSettingsConfig;
  fileCount?: number;
  versionCount?: number;
  messageCount?: number;
  promptCount?: number;
  hydrated?: boolean;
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

export interface GitHubUserProfile {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubAuthStatus {
  configured: boolean;
  clientIdConfigured: boolean;
  clientSecretConfigured: boolean;
  connected: boolean;
  user: GitHubUserProfile | null;
  callbackUrl: string;
}

export interface GitHubBranch {
  name: string;
  sha?: string;
  protected?: boolean;
  isDefault: boolean;
  ahead: number;
  behind: number;
  lastCommitAt: string;
}

export interface GitHubCommit {
  sha: string;
  shortSha?: string;
  message: string;
  author: string;
  timestamp: string;
  branch: string;
  filesChanged: number;
  htmlUrl?: string;
}

export interface GitHubRepo {
  id: string;
  name?: string;
  owner?: string;
  description?: string;
  fullName: string;
  visibility: 'Private' | 'Public';
  defaultBranch: string;
  language: string;
  updatedAt: string;
  htmlUrl?: string;
  linkedProjectId?: string;
  branches: GitHubBranch[];
  commits: GitHubCommit[];
}

export interface GitHubTreeEntry {
  path: string;
  type: 'blob' | 'tree';
  sha: string;
  size: number;
}

export interface RemoteGitHubFile {
  path: string;
  sha: string;
  content: string;
}

export interface GitDiffItem {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'conflict';
  localContent?: string;
  remoteContent?: string;
  remoteSha?: string;
  resolution?: 'local' | 'remote';
}

export interface GitHubCompareResult {
  status: string;
  aheadBy: number;
  behindBy: number;
  totalCommits: number;
  files: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }>;
  commits: GitHubCommit[];
}

export interface DeploymentRecord {
  id: string;
  projectId: string;
  projectName: string;
  environment: 'Production' | 'Preview';
  branch: string;
  commitSha: string;
  provider?: string;
  externalDeploymentId?: string | null;
  isSimulated?: boolean;
  status: 'Live' | 'Failed' | 'Queued' | 'Building' | 'Canceled';
  duration: string;
  durationMs?: number | null;
  url: string;
  createdAt: string;
  updatedAt?: string;
  finishedAt?: string | null;
  logs: string[];
}

export interface EnvVariable {
  id: string;
  projectId?: string;
  projectName?: string;
  key: string;
  value: string;
  maskedValue?: string;
  hasValue?: boolean;
  environment: 'Production' | 'Preview' | 'All';
  isSecret?: boolean;
  updatedAt: string;
}

export interface DomainRecord {
  id: string;
  projectId?: string;
  projectName: string;
  domain: string;
  sslStatus: 'Verified' | 'Pending DNS' | 'Failed';
  target: string;
  vercelConfigured?: boolean;
  mode?: 'vercel' | 'local_record';
  verificationNote?: string;
  verificationRecord?: Record<string, unknown> | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiConfigurationItem {
  id: string;
  projectId?: string | null;
  provider: string;
  configName: string;
  hasSecret: boolean;
  keyLast4?: string | null;
  maskedKey: string;
  publicMetadata: Record<string, unknown>;
  isActive: boolean;
  lastVerifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogItem {
  id: string;
  userId?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  severity: 'info' | 'warning' | 'critical';
  ipAddress?: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface VercelIntegrationStatus {
  configured: boolean;
  source: 'user_config' | 'server_env' | 'none';
  projectId: string | null;
  teamId: string | null;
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

export type PlanTier = 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';
export type PlanId = 'free' | 'starter' | 'pro' | 'enterprise';
export type BillingCycle = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'trialing' | 'pending_payment';
export type PaymentProviderId = 'stripe' | 'razorpay';
export type PaymentStatus = 'created' | 'succeeded' | 'failed' | 'refunded';
export type AdminRoleType = 'user' | 'admin' | 'super_admin';

export interface SubscriptionPlan {
  id: PlanId;
  tier: PlanTier;
  name: string;
  tagline: string;
  monthlyPriceCents: number;
  yearlyPriceCents: number;
  currency: string;
  monthlyAiCredits: number;
  maxProjects: number;
  allowedAiProviders: string[];
  allowedAiModels: string[];
  cloudExecutionMinutes: number;
  storageLimitMb: number;
  maxDeploymentsPerMonth: number;
  githubIntegration: boolean;
  customDomains: boolean;
  priorityProcessing: boolean;
  teamCollaboration: boolean;
  advancedPermissions: boolean;
  customInfrastructure: boolean;
  prioritySupport: boolean;
  isCustomPricing: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface UserSubscription {
  id: string;
  userId: string;
  userEmail: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  provider: PaymentProviderId | 'internal';
  providerSubscriptionId: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  subscriptionId: string | null;
  planId: PlanId;
  billingCycle: BillingCycle;
  provider: PaymentProviderId;
  providerOrderOrSessionId: string;
  providerPaymentId: string | null;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  failureReason: string | null;
  refundedAmountCents: number;
  refundedAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  userId: string;
  userEmail: string;
  paymentId: string;
  planId: PlanId;
  planName: string;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
  status: 'paid' | 'void' | 'refunded';
  periodStart: string;
  periodEnd: string;
  issuedAt: string;
}

export interface UsageRecord {
  id: string;
  userId: string;
  periodKey: string;
  aiTokens: number;
  aiGenerations: number;
  aiProviderUsage: Record<string, { tokens: number; generations: number }>;
  cloudExecutionMinutes: number;
  workspaceHours: number;
  storageMb: number;
  deploymentsCount: number;
  projectCount: number;
  updatedAt: string;
}

export interface CreditBalance {
  userId: string;
  balance: number;
  monthlyAllowance: number;
  periodKey: string;
  updatedAt: string;
}

export interface CreditTransaction {
  id: string;
  userId: string;
  delta: number;
  balanceAfter: number;
  kind: 'plan_grant' | 'ai_usage' | 'cloud_usage' | 'admin_adjustment' | 'refund_clawback';
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface UsageWarning {
  metric: 'credits' | 'projects' | 'cloud' | 'storage' | 'deployments';
  level: 'warning' | 'exceeded';
  message: string;
  percent: number;
}

export interface UsagePercentages {
  credits: number;
  projects: number;
  cloud: number;
  storage: number;
  deployments: number;
}

export interface PaymentProviderReadiness {
  id: PaymentProviderId;
  name: string;
  configured: boolean;
  webhookConfigured: boolean;
  publicKey: string | null;
  missingEnvVars: string[];
  setupInstructions: string[];
}

export interface ServerSessionUser {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRoleType;
  isAdmin: boolean;
}

export interface BillingOverviewResponse {
  user: ServerSessionUser;
  subscription: UserSubscription;
  plan: SubscriptionPlan;
  plans: SubscriptionPlan[];
  credits: CreditBalance;
  usage: UsageRecord;
  percentages: UsagePercentages;
  warnings: UsageWarning[];
  subscriptionHistory: UserSubscription[];
  usageHistory: UsageRecord[];
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  creditHistory: CreditTransaction[];
  paymentProviders: PaymentProviderReadiness[];
}

export interface CheckoutInitiationResult {
  provider: PaymentProviderId;
  paymentId: string;
  amountCents: number;
  currency: string;
  checkoutUrl?: string;
  sessionId?: string;
  orderId?: string;
  razorpayKeyId?: string;
}

export interface AdminUserSummary {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRoleType;
  planId: PlanId;
  planTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  creditBalance: number;
  monthlyAllowance: number;
  aiTokens: number;
  aiGenerations: number;
  cloudMinutes: number;
  storageMb: number;
  createdAt: string;
}

export interface SecurityEventRecord {
  id: string;
  timestamp: string;
  eventType: 'unauthorized_admin_access' | 'rate_limit_exceeded' | 'invalid_signature' | 'quota_exceeded' | 'csrf_blocked' | 'path_traversal_blocked';
  userEmail: string | null;
  ip: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: string;
}

export interface AdminOverviewResponse {
  periodKey: string;
  totalUsers: number;
  activeSubscriptions: number;
  activePaidSubscriptions: number;
  monthlyRecurringRevenueCents: number;
  totalCollectedCents: number;
  subscriptionDistribution: Record<string, number>;
  consumption: {
    totalAiTokens: number;
    totalAiGenerations: number;
    totalCloudMinutes: number;
    totalStorageMb: number;
  };
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  plans: SubscriptionPlan[];
  paymentProviders: PaymentProviderReadiness[];
  securityEvents: SecurityEventRecord[];
}
