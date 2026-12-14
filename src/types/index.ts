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

export type AIModelId =
  | 'forge-sonnet-4'
  | 'forge-pro-reasoner'
  | 'forge-flash-fast'
  | 'forge-coder-32b';

export interface AIModelOption {
  id: AIModelId;
  name: string;
  provider: string;
  contextWindow: string;
  speedNote: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarUrl: string;
  plan: 'Starter' | 'Pro' | 'Team';
}

export interface ProjectFile {
  id: string;
  name: string;
  path: string;
  folder: string;
  language: 'typescript' | 'tsx' | 'css' | 'json' | 'sql' | 'markdown';
  content: string;
  modified: boolean;
  updatedAt: string;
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
  isSandboxSimulation?: boolean;
}

export type ProjectFramework = 'React + Vite' | 'Next.js App' | 'Full-Stack API' | 'Analytics UI';
export type ProjectStatus = 'Draft' | 'Building' | 'Ready' | 'Deployed';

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
  messages: ChatMessage[];
  previewVariant: 'ledger' | 'commerce' | 'telemetry' | 'custom';
}

export interface DatabaseColumn {
  name: string;
  type: string;
  nullable: boolean;
  isPrimary?: boolean;
  defaultValue?: string;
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

export interface AuthProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  usersCount: number;
  note: string;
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
