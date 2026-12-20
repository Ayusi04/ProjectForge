import crypto from 'node:crypto';
import { isBillingMaintenanceError } from '../middleware/billingWriteQuiesce.ts';
import type { AdminRoleType, PlanTier } from './billingStore.ts';
import { getSupabaseAdminClient } from './supabaseService.ts';
import { assertCanCreateProject } from './usageService.ts';
import { assertSafeFilePath } from './securityMiddleware.ts';

export type WorkspaceFramework =
  | 'React + Vite'
  | 'Vite'
  | 'Next.js App'
  | 'Node.js'
  | 'Full-Stack API'
  | 'Analytics UI';

export type WorkspaceStatus = 'Draft' | 'Building' | 'Ready' | 'Deployed';
export type WorkspacePreviewVariant = 'ledger' | 'commerce' | 'telemetry' | 'custom';
export type WorkspaceFileLanguage =
  | 'typescript'
  | 'tsx'
  | 'javascript'
  | 'css'
  | 'json'
  | 'sql'
  | 'markdown'
  | 'html';

export interface DbUserProfileRow {
  id: string;
  email: string;
  display_name: string;
  role_title: string;
  organization: string | null;
  avatar_url: string | null;
  app_role: AdminRoleType;
  plan_tier: PlanTier;
  legacy_user_key: string | null;
  ui_preferences: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface DbProjectRow {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  description: string;
  framework: WorkspaceFramework;
  status: WorkspaceStatus;
  preview_variant: WorkspacePreviewVariant;
  preview_url: string;
  branch: string;
  repo_name: string | null;
  folders: string[] | null;
  created_at: string;
  updated_at: string;
}

export interface DbProjectFileRow {
  id: string;
  project_id: string;
  user_id: string;
  path: string;
  name: string;
  folder: string;
  language: WorkspaceFileLanguage;
  content: string;
  sha256: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbProjectVersionRow {
  id: string;
  project_id: string;
  user_id: string;
  label: string;
  summary: string;
  modified_files: string[] | null;
  files_snapshot: Array<{
    id?: string;
    name?: string;
    path: string;
    folder?: string;
    language?: WorkspaceFileLanguage;
    content: string;
    updatedAt?: string;
  }> | null;
  created_at: string;
}

export interface DbProjectSettingsRow {
  id: string;
  project_id: string | null;
  user_id: string;
  default_model_id: string;
  ai_temperature: number;
  custom_system_prompt: string | null;
  build_command: string;
  output_directory: string;
  editor_preferences: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface DbAiHistoryRow {
  id: string;
  project_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  provider_id: string | null;
  model_id: string | null;
  changed_files: string[] | null;
  pending_changes: Record<string, unknown> | null;
  attachments: unknown[] | null;
  tokens_input: number;
  tokens_output: number;
  credits_used: number;
  status: 'completed' | 'failed' | 'applied' | 'rejected';
  error_message: string | null;
  error_code: string | null;
  created_at: string;
}

export interface WorkspaceUserProfileDto {
  id: string;
  email: string;
  displayName: string;
  roleTitle: string;
  organization: string;
  avatarUrl: string;
  appRole: AdminRoleType;
  planTier: PlanTier;
  uiPreferences: Record<string, unknown>;
  importedLocalProjects: Record<string, { projectId: string; importedAt: string }>;
  updatedAt: string;
}

export interface WorkspaceProjectSettingsDto {
  id?: string;
  projectId: string | null;
  defaultModelId: string;
  aiTemperature: number;
  customSystemPrompt: string;
  buildCommand: string;
  outputDirectory: string;
  editorPreferences: Record<string, unknown>;
  updatedAt?: string;
}

export interface WorkspaceProjectFileDto {
  id: string;
  name: string;
  path: string;
  folder: string;
  language: WorkspaceFileLanguage;
  content: string;
  savedContent: string;
  modified: boolean;
  updatedAt: string;
}

export interface WorkspaceProjectVersionDto {
  id: string;
  label: string;
  summary: string;
  createdAt: string;
  modifiedFiles: string[];
  filesSnapshot: WorkspaceProjectFileDto[];
}

export interface WorkspaceMessageDto {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  providerId?: string;
  modelId?: string;
  changedFiles?: string[];
  attachments?: unknown[];
  tokensInput?: number;
  tokensOutput?: number;
  creditsUsed?: number;
  status?: 'completed' | 'failed' | 'applied' | 'rejected';
  aborted?: boolean;
  error?: string;
  errorCode?: string;
  pendingChanges?: Record<string, unknown>;
}

export interface WorkspaceProjectDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  framework: WorkspaceFramework;
  status: WorkspaceStatus;
  updatedAt: string;
  createdAt: string;
  previewUrl: string;
  branch: string;
  repoName: string;
  folders: string[];
  files: WorkspaceProjectFileDto[];
  messages: WorkspaceMessageDto[];
  versions: WorkspaceProjectVersionDto[];
  previewVariant: WorkspacePreviewVariant;
  settings: WorkspaceProjectSettingsDto;
  fileCount?: number;
  versionCount?: number;
  messageCount?: number;
  promptCount?: number;
  hydrated?: boolean;
}

export interface WorkspaceDbAdapter {
  getProfile(userId: string): Promise<DbUserProfileRow | null>;
  ensureProfile(params: {
    userId: string;
    email: string;
    displayName: string;
  }): Promise<DbUserProfileRow>;
  updateProfile(
    userId: string,
    patch: Partial<{
      display_name: string;
      role_title: string;
      organization: string | null;
      avatar_url: string | null;
      ui_preferences: Record<string, unknown>;
    }>
  ): Promise<DbUserProfileRow>;

  listProjectsByUser(userId: string): Promise<DbProjectRow[]>;
  getProjectById(projectId: string): Promise<DbProjectRow | null>;
  createProject(input: {
    user_id: string;
    name: string;
    slug: string;
    description: string;
    framework: WorkspaceFramework;
    status: WorkspaceStatus;
    preview_variant: WorkspacePreviewVariant;
    preview_url: string;
    branch: string;
    repo_name: string | null;
    folders: string[];
  }): Promise<DbProjectRow>;
  updateProject(
    projectId: string,
    userId: string,
    patch: Partial<{
      name: string;
      slug: string;
      description: string;
      framework: WorkspaceFramework;
      status: WorkspaceStatus;
      preview_variant: WorkspacePreviewVariant;
      preview_url: string;
      branch: string;
      repo_name: string | null;
      folders: string[];
    }>
  ): Promise<DbProjectRow>;
  deleteProject(projectId: string, userId: string): Promise<void>;

  listFilesByUser(userId: string): Promise<DbProjectFileRow[]>;
  listFileSummariesByUser?(userId: string): Promise<Array<{ project_id: string; path: string }>>;
  listVersionSummariesByUser?(userId: string): Promise<Array<{ project_id: string }>>;
  listMessageSummariesByUser?(userId: string): Promise<Array<{ project_id: string; role: 'user' | 'assistant' }>>;
  listFilesByProject(projectId: string, userId: string): Promise<DbProjectFileRow[]>;
  upsertFiles(
    rows: Array<{
      project_id: string;
      user_id: string;
      path: string;
      name: string;
      folder: string;
      language: WorkspaceFileLanguage;
      content: string;
      sha256: string;
    }>
  ): Promise<DbProjectFileRow[]>;
  renameFile(params: {
    projectId: string;
    userId: string;
    oldPath: string;
    newPath: string;
    newName: string;
    newFolder: string;
    newLanguage: WorkspaceFileLanguage;
  }): Promise<DbProjectFileRow | null>;
  deleteFile(projectId: string, userId: string, filePath: string): Promise<boolean>;
  deleteFilesByPaths(projectId: string, userId: string, paths: string[]): Promise<void>;

  listVersionsByUser(userId: string): Promise<DbProjectVersionRow[]>;
  listVersionsByProject(projectId: string, userId: string): Promise<DbProjectVersionRow[]>;
  getVersionById(
    projectId: string,
    versionId: string,
    userId: string
  ): Promise<DbProjectVersionRow | null>;
  createVersion(input: {
    project_id: string;
    user_id: string;
    label: string;
    summary: string;
    modified_files: string[];
    files_snapshot: DbProjectVersionRow['files_snapshot'];
  }): Promise<DbProjectVersionRow>;

  listSettingsByUser(userId: string): Promise<DbProjectSettingsRow[]>;
  getSettingsForProject(projectId: string | null, userId: string): Promise<DbProjectSettingsRow | null>;
  upsertSettings(input: {
    project_id: string | null;
    user_id: string;
    default_model_id: string;
    ai_temperature: number;
    custom_system_prompt: string | null;
    build_command: string;
    output_directory: string;
    editor_preferences: Record<string, unknown>;
  }): Promise<DbProjectSettingsRow>;

  listMessagesByUser(userId: string): Promise<DbAiHistoryRow[]>;
  listMessagesByProject(projectId: string, userId: string): Promise<DbAiHistoryRow[]>;
  replaceProjectMessages(
    projectId: string,
    userId: string,
    messages: Array<{
      id?: string;
      role: 'user' | 'assistant';
      content: string;
      provider_id?: string | null;
      model_id: string | null;
      changed_files: string[];
      pending_changes: Record<string, unknown> | null;
      attachments: unknown[];
      tokens_input?: number;
      tokens_output?: number;
      credits_used?: number;
      status: 'completed' | 'failed' | 'applied' | 'rejected';
      error_message: string | null;
      error_code: string | null;
      created_at?: string;
    }>
  ): Promise<DbAiHistoryRow[]>;

  logActivity(input: {
    user_id: string;
    project_id?: string | null;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_FRAMEWORKS = new Set<WorkspaceFramework>([
  'React + Vite',
  'Vite',
  'Next.js App',
  'Node.js',
  'Full-Stack API',
  'Analytics UI',
]);
const ALLOWED_STATUSES = new Set<WorkspaceStatus>(['Draft', 'Building', 'Ready', 'Deployed']);
const ALLOWED_VARIANTS = new Set<WorkspacePreviewVariant>([
  'ledger',
  'commerce',
  'telemetry',
  'custom',
]);
const ALLOWED_LANGUAGES = new Set<WorkspaceFileLanguage>([
  'typescript',
  'tsx',
  'javascript',
  'css',
  'json',
  'sql',
  'markdown',
  'html',
]);

const MAX_FILES_PER_BATCH = 100;
const MAX_SINGLE_FILE_BYTES = 1024 * 1024; // 1 MB
const MAX_BATCH_BYTES = 4 * 1024 * 1024; // 4 MB

function httpError(status: number, code: string, message: string): Error & { status: number; code: string } {
  return Object.assign(new Error(message), { status, code });
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function assertValidUuid(value: unknown, field = 'projectId'): string {
  if (!isValidUuid(value)) {
    throw httpError(
      400,
      field === 'projectId' ? 'INVALID_PROJECT_ID' : 'INVALID_ID',
      `Invalid ${field}: expected UUID.`
    );
  }
  return value.trim();
}

export function validateWorkspaceFilePath(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw httpError(400, 'INVALID_FILE_PATH', 'File path must be a string.');
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 240 ||
    trimmed.startsWith('/') ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('//') ||
    trimmed.includes('\0')
  ) {
    throw httpError(400, 'INVALID_FILE_PATH', `Unsafe or invalid file path: "${trimmed}"`);
  }
  const segments = trimmed.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
    throw httpError(400, 'INVALID_FILE_PATH', `Invalid file path segments in "${trimmed}"`);
  }
  const normalized = segments.join('/');
  const baseName = segments[segments.length - 1];
  if (/^\.env(\..+)?$/i.test(baseName) && !baseName.endsWith('.env.example')) {
    throw httpError(
      400,
      'INVALID_FILE_PATH',
      'Secret .env files cannot be stored in workspace source files. Use .env.example or environment configuration.'
    );
  }
  return normalized;
}

export function validateWorkspaceFolderPath(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw httpError(400, 'INVALID_FOLDER_PATH', 'Folder path must be a string.');
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (
    !trimmed ||
    trimmed === 'root' ||
    trimmed.length > 200 ||
    trimmed.startsWith('/') ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('//') ||
    trimmed.includes('\0')
  ) {
    throw httpError(400, 'INVALID_FOLDER_PATH', `Unsafe or invalid folder path: "${trimmed}"`);
  }
  return trimmed;
}

function detectLanguage(filePath: string): WorkspaceFileLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts')) return 'typescript';
  if (lower.endsWith('.jsx') || lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.html')) return 'html';
  return 'typescript';
}

function parseFolderAndName(filePath: string): { folder: string; name: string } {
  const idx = filePath.lastIndexOf('/');
  if (idx === -1) {
    return { folder: 'root', name: filePath };
  }
  return {
    folder: filePath.slice(0, idx),
    name: filePath.slice(idx + 1),
  };
}

function expandFolderHierarchy(folderPath: string, target: Set<string>): void {
  if (!folderPath || folderPath === 'root') return;
  const parts = folderPath.split('/').filter(Boolean);
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    target.add(acc);
  }
}

function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function slugifyProjectName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 52);
  return base || 'untitled-project';
}

function sanitizeAvatarUrl(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'string') {
    throw httpError(400, 'INVALID_AVATAR_URL', 'Avatar URL must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw httpError(400, 'INVALID_AVATAR_URL', 'Avatar URL is too long.');
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('bad protocol');
    }
    return parsed.toString();
  } catch {
    throw httpError(400, 'INVALID_AVATAR_URL', 'Avatar URL must use http(s) or a relative path.');
  }
}

function sanitizeFramework(raw: unknown): WorkspaceFramework {
  if (typeof raw === 'string' && ALLOWED_FRAMEWORKS.has(raw as WorkspaceFramework)) {
    return raw as WorkspaceFramework;
  }
  return 'React + Vite';
}

function sanitizeStatus(raw: unknown): WorkspaceStatus {
  if (typeof raw === 'string' && ALLOWED_STATUSES.has(raw as WorkspaceStatus)) {
    return raw as WorkspaceStatus;
  }
  return 'Draft';
}

function sanitizePreviewVariant(raw: unknown): WorkspacePreviewVariant {
  if (typeof raw === 'string' && ALLOWED_VARIANTS.has(raw as WorkspacePreviewVariant)) {
    return raw as WorkspacePreviewVariant;
  }
  return 'custom';
}

function sanitizeLanguage(raw: unknown, filePath: string): WorkspaceFileLanguage {
  if (typeof raw === 'string' && ALLOWED_LANGUAGES.has(raw as WorkspaceFileLanguage)) {
    return raw as WorkspaceFileLanguage;
  }
  return detectLanguage(filePath);
}

function buildStarterFiles(name: string, slug: string, description: string, framework: WorkspaceFramework) {
  const isNodeOnly = framework === 'Node.js';
  const entry = isNodeOnly
    ? {
        path: 'src/index.js',
        language: 'javascript' as WorkspaceFileLanguage,
        content: `import http from 'node:http';

const PORT = Number(process.env.PORT || 3000);
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ service: ${JSON.stringify(name)}, status: 'ok', path: req.url }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(${JSON.stringify(name)} + ' listening on port ' + PORT);
});`,
      }
    : {
        path: 'src/App.tsx',
        language: 'tsx' as WorkspaceFileLanguage,
        content: `export default function App() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <div className="max-w-4xl mx-auto space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">${name.replace(/[<>&"`]/g, '')}</h1>
        <p className="text-sm text-zinc-400">
          ${(description || 'Workspace initialized. Prompt the AI builder to scaffold components and pages.').replace(/[<>&"`]/g, '')}
        </p>
      </div>
    </main>
  );
}`,
      };

  const css = {
    path: 'src/styles/globals.css',
    language: 'css' as WorkspaceFileLanguage,
    content: `@import "tailwindcss";\n\nbody {\n  background: #09090b;\n  color: #f4f4f5;\n}\n`,
  };

  const pkg = {
    path: 'package.json',
    language: 'json' as WorkspaceFileLanguage,
    content: JSON.stringify(
      {
        name: slug,
        version: '0.1.0',
        private: true,
        type: 'module',
        scripts: isNodeOnly
          ? { dev: 'node src/index.js', start: 'node src/index.js' }
          : { dev: 'vite --port 3000', build: 'vite build' },
        dependencies: isNodeOnly
          ? {}
          : {
              react: '^19.0.1',
              'react-dom': '^19.0.1',
              'lucide-react': '^0.546.0',
            },
      },
      null,
      2
    ),
  };

  return isNodeOnly ? [entry, pkg] : [entry, css, pkg];
}

function formatProfileDto(row: DbUserProfileRow): WorkspaceUserProfileDto {
  const uiPrefs = row.ui_preferences && typeof row.ui_preferences === 'object' ? row.ui_preferences : {};
  const importedRaw = (uiPrefs as { importedLocalProjects?: unknown }).importedLocalProjects;
  const importedLocalProjects: Record<string, { projectId: string; importedAt: string }> = {};
  if (importedRaw && typeof importedRaw === 'object' && !Array.isArray(importedRaw)) {
    for (const [key, val] of Object.entries(importedRaw as Record<string, unknown>)) {
      if (
        val &&
        typeof val === 'object' &&
        typeof (val as { projectId?: unknown }).projectId === 'string'
      ) {
        importedLocalProjects[key] = {
          projectId: (val as { projectId: string }).projectId,
          importedAt:
            typeof (val as { importedAt?: unknown }).importedAt === 'string'
              ? (val as { importedAt: string }).importedAt
              : row.updated_at,
        };
      }
    }
  }

  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name || 'Developer',
    roleTitle: row.role_title || 'Full-Stack Engineer',
    organization: row.organization || '',
    avatarUrl: row.avatar_url || '',
    appRole: row.app_role || 'user',
    planTier: row.plan_tier || 'FREE',
    uiPreferences: uiPrefs,
    importedLocalProjects,
    updatedAt: row.updated_at,
  };
}

function formatSettingsDto(row: DbProjectSettingsRow | null, projectId: string | null): WorkspaceProjectSettingsDto {
  if (!row) {
    return {
      projectId,
      defaultModelId: 'gemini-4-hydrogen',
      aiTemperature: 0.4,
      customSystemPrompt:
        'Always generate modern React 19 functional components with TypeScript and Tailwind CSS v4.',
      buildCommand: 'npm run build',
      outputDirectory: 'dist',
      editorPreferences: {
        editorFont: 'JetBrains Mono',
        tabSize: 2,
        wordWrap: 'on',
        minimap: false,
      },
    };
  }
  return {
    id: row.id,
    projectId: row.project_id,
    defaultModelId: row.default_model_id || 'gemini-4-hydrogen',
    aiTemperature: Number(row.ai_temperature ?? 0.4),
    customSystemPrompt: row.custom_system_prompt ?? '',
    buildCommand: row.build_command || 'npm run build',
    outputDirectory: row.output_directory || 'dist',
    editorPreferences:
      row.editor_preferences && typeof row.editor_preferences === 'object'
        ? row.editor_preferences
        : {},
    updatedAt: row.updated_at,
  };
}

function formatFileDto(row: DbProjectFileRow): WorkspaceProjectFileDto {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    folder: !row.folder || row.folder === '' ? 'root' : row.folder,
    language: sanitizeLanguage(row.language, row.path),
    content: row.content ?? '',
    savedContent: row.content ?? '',
    modified: false,
    updatedAt: row.updated_at,
  };
}

function formatVersionDto(row: DbProjectVersionRow): WorkspaceProjectVersionDto {
  const snapshotRaw = Array.isArray(row.files_snapshot) ? row.files_snapshot : [];
  const filesSnapshot: WorkspaceProjectFileDto[] = snapshotRaw.map((f, idx) => {
    const cleanPath = f.path || `file_${idx}.ts`;
    const parsed = parseFolderAndName(cleanPath);
    return {
      id: f.id || `snap_${row.id}_${idx}`,
      name: f.name || parsed.name,
      path: cleanPath,
      folder: f.folder && f.folder !== '' ? f.folder : parsed.folder,
      language: sanitizeLanguage(f.language, cleanPath),
      content: typeof f.content === 'string' ? f.content : '',
      savedContent: typeof f.content === 'string' ? f.content : '',
      modified: false,
      updatedAt: f.updatedAt || row.created_at,
    };
  });

  return {
    id: row.id,
    label: row.label,
    summary: row.summary || '',
    createdAt: row.created_at,
    modifiedFiles: Array.isArray(row.modified_files) ? row.modified_files : [],
    filesSnapshot,
  };
}

function formatMessageDto(row: DbAiHistoryRow): WorkspaceMessageDto {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    timestamp: row.created_at,
    providerId: row.provider_id ?? undefined,
    modelId: row.model_id ?? undefined,
    changedFiles: Array.isArray(row.changed_files) && row.changed_files.length > 0 ? row.changed_files : undefined,
    attachments: Array.isArray(row.attachments) && row.attachments.length > 0 ? row.attachments : undefined,
    tokensInput: Number(row.tokens_input ?? 0) || undefined,
    tokensOutput: Number(row.tokens_output ?? 0) || undefined,
    creditsUsed: Number(row.credits_used ?? 0) || undefined,
    status: row.status,
    aborted: row.error_code === 'STREAM_ABORTED' ? true : undefined,
    error: row.error_message ?? undefined,
    errorCode: row.error_code ?? undefined,
    pendingChanges:
      row.pending_changes && typeof row.pending_changes === 'object' ? row.pending_changes : undefined,
  };
}

function hydrateProjectDto(params: {
  project: DbProjectRow;
  files: DbProjectFileRow[];
  versions: DbProjectVersionRow[];
  settings: DbProjectSettingsRow | null;
  messages: DbAiHistoryRow[];
  fileCount?: number;
  versionCount?: number;
  messageCount?: number;
  promptCount?: number;
  hydrated?: boolean;
}): WorkspaceProjectDto {
  const hydrated = params.hydrated ?? true;
  const promptCount =
    params.promptCount ??
    params.messages.filter((m) => m.role === 'user').length;
  return {
    id: params.project.id,
    name: params.project.name,
    slug: params.project.slug,
    description: params.project.description || '',
    framework: sanitizeFramework(params.project.framework),
    status: sanitizeStatus(params.project.status),
    updatedAt: params.project.updated_at,
    createdAt: params.project.created_at,
    previewUrl: params.project.preview_url || '',
    branch: params.project.branch || 'main',
    repoName: params.project.repo_name || '',
    folders: Array.isArray(params.project.folders) ? params.project.folders : [],
    files: params.files.map(formatFileDto),
    messages: params.messages.map(formatMessageDto),
    versions: params.versions.map(formatVersionDto),
    previewVariant: sanitizePreviewVariant(params.project.preview_variant),
    settings: formatSettingsDto(params.settings, params.project.id),
    fileCount: params.fileCount ?? params.files.length,
    versionCount: params.versionCount ?? params.versions.length,
    messageCount: params.messageCount ?? params.messages.length,
    promptCount,
    hydrated,
  };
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

export function createSupabaseWorkspaceDbAdapter(): WorkspaceDbAdapter {
  const client = () => getSupabaseAdminClient();

  return {
    async getProfile(userId) {
      const { data, error } = await client()
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle<DbUserProfileRow>();
      throwIfSupabaseError(error, 'Failed to load user profile');
      return data ?? null;
    },

    async ensureProfile({ userId, email, displayName }) {
      const existing = await this.getProfile(userId);
      if (existing) return existing;

      const { data, error } = await client()
        .from('user_profiles')
        .upsert(
          {
            id: userId,
            email: email.toLowerCase(),
            display_name: displayName || email.split('@')[0] || 'Developer',
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single<DbUserProfileRow>();
      throwIfSupabaseError(error, 'Failed to initialize user profile');
      return requireSingleRow(data, 'Failed to initialize user profile');
    },

    async updateProfile(userId, patch) {
      const { data, error } = await client()
        .from('user_profiles')
        .update(patch)
        .eq('id', userId)
        .select('*')
        .single<DbUserProfileRow>();
      throwIfSupabaseError(error, 'Failed to update user profile');
      return requireSingleRow(data, 'Failed to update user profile');
    },

    async listProjectsByUser(userId) {
      const { data, error } = await client()
        .from('projects')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .returns<DbProjectRow[]>();
      throwIfSupabaseError(error, 'Failed to list projects');
      return data ?? [];
    },

    async getProjectById(projectId) {
      const { data, error } = await client()
        .from('projects')
        .select('*')
        .eq('id', projectId)
        .maybeSingle<DbProjectRow>();
      throwIfSupabaseError(error, 'Failed to load project');
      return data ?? null;
    },

    async createProject(input) {
      const { data, error } = await client()
        .from('projects')
        .insert(input)
        .select('*')
        .single<DbProjectRow>();
      throwIfSupabaseError(error, 'Failed to create project');
      return requireSingleRow(data, 'Failed to create project');
    },

    async updateProject(projectId, userId, patch) {
      const { data, error } = await client()
        .from('projects')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', projectId)
        .eq('user_id', userId)
        .select('*')
        .single<DbProjectRow>();
      throwIfSupabaseError(error, 'Failed to update project');
      return requireSingleRow(data, 'Failed to update project');
    },

    async deleteProject(projectId, userId) {
      const { error } = await client()
        .from('projects')
        .delete()
        .eq('id', projectId)
        .eq('user_id', userId);
      throwIfSupabaseError(error, 'Failed to delete project');
    },

    async listFilesByUser(userId) {
      const { data, error } = await client()
        .from('project_files')
        .select('*')
        .eq('user_id', userId)
        .order('path', { ascending: true })
        .returns<DbProjectFileRow[]>();
      throwIfSupabaseError(error, 'Failed to list workspace files');
      return data ?? [];
    },

    async listFileSummariesByUser(userId) {
      const { data, error } = await client()
        .from('project_files')
        .select('project_id, path')
        .eq('user_id', userId)
        .returns<Array<{ project_id: string; path: string }>>();
      throwIfSupabaseError(error, 'Failed to summarize workspace files');
      return data ?? [];
    },

    async listVersionSummariesByUser(userId) {
      const { data, error } = await client()
        .from('project_versions')
        .select('project_id')
        .eq('user_id', userId)
        .returns<Array<{ project_id: string }>>();
      throwIfSupabaseError(error, 'Failed to summarize project versions');
      return data ?? [];
    },

    async listMessageSummariesByUser(userId) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .select('project_id, role')
        .eq('user_id', userId)
        .returns<Array<{ project_id: string; role: 'user' | 'assistant' }>>();
      throwIfSupabaseError(error, 'Failed to summarize AI history');
      return data ?? [];
    },

    async listFilesByProject(projectId, userId) {
      const { data, error } = await client()
        .from('project_files')
        .select('*')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .order('path', { ascending: true })
        .returns<DbProjectFileRow[]>();
      throwIfSupabaseError(error, 'Failed to load project files');
      return data ?? [];
    },

    async upsertFiles(rows) {
      if (rows.length === 0) return [];
      const { data, error } = await client()
        .from('project_files')
        .upsert(rows, { onConflict: 'project_id,path' })
        .select('*')
        .returns<DbProjectFileRow[]>();
      throwIfSupabaseError(error, 'Failed to save project files');
      return data ?? [];
    },

    async renameFile({ projectId, userId, oldPath, newPath, newName, newFolder, newLanguage }) {
      const { data, error } = await client()
        .from('project_files')
        .update({
          path: newPath,
          name: newName,
          folder: newFolder,
          language: newLanguage,
          updated_at: new Date().toISOString(),
        })
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .eq('path', oldPath)
        .select('*')
        .maybeSingle<DbProjectFileRow>();
      throwIfSupabaseError(error, 'Failed to rename file');
      return data ?? null;
    },

    async deleteFile(projectId, userId, filePath) {
      const { data, error } = await client()
        .from('project_files')
        .delete()
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .eq('path', filePath)
        .select('id');
      throwIfSupabaseError(error, 'Failed to delete file');
      return Array.isArray(data) && data.length > 0;
    },

    async deleteFilesByPaths(projectId, userId, paths) {
      if (paths.length === 0) return;
      const { error } = await client()
        .from('project_files')
        .delete()
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .in('path', paths);
      throwIfSupabaseError(error, 'Failed to delete files');
    },

    async listVersionsByUser(userId) {
      const { data, error } = await client()
        .from('project_versions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .returns<DbProjectVersionRow[]>();
      throwIfSupabaseError(error, 'Failed to load version history');
      return data ?? [];
    },

    async listVersionsByProject(projectId, userId) {
      const { data, error } = await client()
        .from('project_versions')
        .select('*')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .returns<DbProjectVersionRow[]>();
      throwIfSupabaseError(error, 'Failed to load project versions');
      return data ?? [];
    },

    async getVersionById(projectId, versionId, userId) {
      const { data, error } = await client()
        .from('project_versions')
        .select('*')
        .eq('id', versionId)
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .maybeSingle<DbProjectVersionRow>();
      throwIfSupabaseError(error, 'Failed to load version snapshot');
      return data ?? null;
    },

    async createVersion(input) {
      const { data, error } = await client()
        .from('project_versions')
        .insert(input)
        .select('*')
        .single<DbProjectVersionRow>();
      throwIfSupabaseError(error, 'Failed to save version snapshot');
      return requireSingleRow(data, 'Failed to save version snapshot');
    },

    async listSettingsByUser(userId) {
      const { data, error } = await client()
        .from('project_settings')
        .select('*')
        .eq('user_id', userId)
        .returns<DbProjectSettingsRow[]>();
      throwIfSupabaseError(error, 'Failed to load project settings');
      return data ?? [];
    },

    async getSettingsForProject(projectId, userId) {
      const query = client()
        .from('project_settings')
        .select('*')
        .eq('user_id', userId);
      if (projectId === null) {
        const { data, error } = await query
          .is('project_id', null)
          .order('updated_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1)
          .returns<DbProjectSettingsRow[]>();
        throwIfSupabaseError(error, 'Failed to load settings');
        return data?.[0] ?? null;
      }
      const { data, error } = await query
        .eq('project_id', projectId)
        .maybeSingle<DbProjectSettingsRow>();
      throwIfSupabaseError(error, 'Failed to load settings');
      return data ?? null;
    },

    async upsertSettings(input) {
      if (input.project_id === null) {
        const updatePatch = {
          default_model_id: input.default_model_id,
          ai_temperature: input.ai_temperature,
          custom_system_prompt: input.custom_system_prompt,
          build_command: input.build_command,
          output_directory: input.output_directory,
          editor_preferences: input.editor_preferences,
        };

        const existing = await this.getSettingsForProject(null, input.user_id);
        if (existing) {
          const { data, error } = await client()
            .from('project_settings')
            .update(updatePatch)
            .eq('id', existing.id)
            .eq('user_id', input.user_id)
            .select('*')
            .single<DbProjectSettingsRow>();
          throwIfSupabaseError(error, 'Failed to update user preferences');
          return requireSingleRow(data, 'Failed to update user preferences');
        }

        const { data: inserted, error: insertError } = await client()
          .from('project_settings')
          .insert(input)
          .select('*')
          .single<DbProjectSettingsRow>();

        if (!insertError) {
          return requireSingleRow(inserted, 'Failed to save user preferences');
        }

        if (insertError.code === '23505') {
          const winner = await this.getSettingsForProject(null, input.user_id);
          if (winner) {
            const { data: retried, error: retryError } = await client()
              .from('project_settings')
              .update(updatePatch)
              .eq('id', winner.id)
              .eq('user_id', input.user_id)
              .select('*')
              .single<DbProjectSettingsRow>();
            throwIfSupabaseError(retryError, 'Failed to update user preferences');
            return requireSingleRow(retried, 'Failed to update user preferences');
          }
        }

        throwIfSupabaseError(insertError, 'Failed to save user preferences');
        throw httpError(500, 'DATABASE_ERROR', 'Failed to save user preferences.');
      }

      const { data, error } = await client()
        .from('project_settings')
        .upsert(input, { onConflict: 'project_id' })
        .select('*')
        .single<DbProjectSettingsRow>();
      throwIfSupabaseError(error, 'Failed to save project settings');
      return requireSingleRow(data, 'Failed to save project settings');
    },

    async listMessagesByUser(userId) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .returns<DbAiHistoryRow[]>();
      throwIfSupabaseError(error, 'Failed to load AI generation history');
      return data ?? [];
    },

    async listMessagesByProject(projectId, userId) {
      const { data, error } = await client()
        .from('ai_generation_history')
        .select('*')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .returns<DbAiHistoryRow[]>();
      throwIfSupabaseError(error, 'Failed to load project messages');
      return data ?? [];
    },

    async replaceProjectMessages(projectId, userId, messages) {
      if (messages.length === 0) {
        const { error: delError } = await client()
          .from('ai_generation_history')
          .delete()
          .eq('project_id', projectId)
          .eq('user_id', userId);
        throwIfSupabaseError(delError, 'Failed to sync project messages');
        return [];
      }

      const baseMs = Date.now();
      const seenIds = new Set<string>();
      const rows = messages.map((m, index) => {
        const candidateId = typeof m.id === 'string' && isValidUuid(m.id) ? m.id.trim() : '';
        const id = candidateId && !seenIds.has(candidateId) ? candidateId : crypto.randomUUID();
        seenIds.add(id);
        const createdAt =
          typeof m.created_at === 'string' && m.created_at.trim()
            ? m.created_at.trim()
            : new Date(baseMs + index).toISOString();
        return {
          id,
          project_id: projectId,
          user_id: userId,
          role: m.role,
          content: m.content,
          provider_id: m.provider_id ?? null,
          model_id: m.model_id ?? null,
          changed_files: m.changed_files ?? [],
          pending_changes: m.pending_changes ?? null,
          attachments: m.attachments ?? [],
          tokens_input: m.tokens_input ?? 0,
          tokens_output: m.tokens_output ?? 0,
          credits_used: m.credits_used ?? 0,
          status: m.status,
          error_message: m.error_message ?? null,
          error_code: m.error_code ?? null,
          created_at: createdAt,
        };
      });

      const { data: savedRows, error: upsertError } = await client()
        .from('ai_generation_history')
        .upsert(rows, { onConflict: 'id' })
        .select('*')
        .order('created_at', { ascending: true })
        .returns<DbAiHistoryRow[]>();
      throwIfSupabaseError(upsertError, 'Failed to save project messages');

      const keepList = `(${rows.map((r) => r.id).join(',')})`;
      const { error: pruneError } = await client()
        .from('ai_generation_history')
        .delete()
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .not('id', 'in', keepList);
      throwIfSupabaseError(pruneError, 'Failed to prune removed project messages');

      return savedRows ?? [];
    },

    async logActivity(input) {
      try {
        await client().from('user_activity_logs').insert({
          user_id: input.user_id,
          project_id: input.project_id ?? null,
          action: input.action,
          resource_type: input.resource_type,
          resource_id: input.resource_id ?? null,
          severity: 'info',
          metadata: input.metadata ?? {},
        });
      } catch {
        // Non-blocking audit log
      }
    },
  };
}

export function createWorkspaceService(customAdapter?: WorkspaceDbAdapter) {
  const db = customAdapter ?? createSupabaseWorkspaceDbAdapter();

  async function requireOwnedProject(projectIdRaw: string, userId: string): Promise<DbProjectRow> {
    const projectId = assertValidUuid(projectIdRaw, 'projectId');
    const project = await db.getProjectById(projectId);
    if (!project) {
      throw httpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    if (project.user_id !== userId) {
      throw httpError(
        403,
        'PROJECT_FORBIDDEN',
        'Forbidden: you do not have permission to access this project.'
      );
    }
    return project;
  }

  async function ensureUniqueSlug(userId: string, desiredName: string, excludeProjectId?: string): Promise<string> {
    const existing = await db.listProjectsByUser(userId);
    const usedSlugs = new Set(
      existing.filter((p) => p.id !== excludeProjectId).map((p) => p.slug.toLowerCase())
    );
    const base = slugifyProjectName(desiredName);
    if (!usedSlugs.has(base)) return base;
    let counter = 2;
    while (usedSlugs.has(`${base}-${counter}`)) {
      counter++;
    }
    return `${base}-${counter}`;
  }

  async function hydrateSingleProject(project: DbProjectRow, userId: string): Promise<WorkspaceProjectDto> {
    const [files, versions, settings, messages] = await Promise.all([
      db.listFilesByProject(project.id, userId),
      db.listVersionsByProject(project.id, userId),
      db.getSettingsForProject(project.id, userId),
      db.listMessagesByProject(project.id, userId),
    ]);
    return hydrateProjectDto({ project, files, versions, settings, messages });
  }

  return {
    async getUserProfileAndPreferences(authUser: {
      userId: string;
      email: string;
      displayName: string;
    }) {
      const profileRow = await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName,
      });
      const globalSettingsRow = await db.getSettingsForProject(null, authUser.userId);
      return {
        profile: formatProfileDto(profileRow),
        preferences: formatSettingsDto(globalSettingsRow, null),
      };
    },

    async updateUserProfileAndPreferences(
      authUser: { userId: string; email: string; displayName: string },
      body: {
        displayName?: unknown;
        roleTitle?: unknown;
        organization?: unknown;
        avatarUrl?: unknown;
        uiPreferences?: unknown;
        preferences?: {
          defaultModelId?: unknown;
          aiTemperature?: unknown;
          customSystemPrompt?: unknown;
          buildCommand?: unknown;
          outputDirectory?: unknown;
          editorPreferences?: unknown;
        };
      }
    ) {
      const existing = await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName,
      });

      const patch: Parameters<WorkspaceDbAdapter['updateProfile']>[1] = {};
      if (typeof body.displayName === 'string') {
        const trimmed = body.displayName.trim().slice(0, 80);
        if (!trimmed) throw httpError(400, 'INVALID_PROFILE', 'Display name cannot be empty.');
        patch.display_name = trimmed;
      }
      if (typeof body.roleTitle === 'string') {
        patch.role_title = body.roleTitle.trim().slice(0, 80) || 'Full-Stack Engineer';
      }
      if (body.organization !== undefined) {
        patch.organization =
          typeof body.organization === 'string' && body.organization.trim()
            ? body.organization.trim().slice(0, 100)
            : null;
      }
      const nextAvatar = sanitizeAvatarUrl(body.avatarUrl);
      if (nextAvatar !== undefined) {
        patch.avatar_url = nextAvatar;
      }
      if (body.uiPreferences && typeof body.uiPreferences === 'object' && !Array.isArray(body.uiPreferences)) {
        const merged = {
          ...(existing.ui_preferences ?? {}),
          ...(body.uiPreferences as Record<string, unknown>),
        };
        // Preserve server-managed importedLocalProjects key
        if (existing.ui_preferences && 'importedLocalProjects' in existing.ui_preferences) {
          merged.importedLocalProjects = existing.ui_preferences.importedLocalProjects;
        }
        patch.ui_preferences = merged;
      }

      const updatedProfile =
        Object.keys(patch).length > 0
          ? await db.updateProfile(authUser.userId, patch)
          : existing;

      let updatedPrefsRow = await db.getSettingsForProject(null, authUser.userId);
      if (body.preferences && typeof body.preferences === 'object') {
        const current = formatSettingsDto(updatedPrefsRow, null);
        const temp =
          typeof body.preferences.aiTemperature === 'number' &&
          Number.isFinite(body.preferences.aiTemperature)
            ? Math.min(2, Math.max(0, body.preferences.aiTemperature))
            : current.aiTemperature;
        updatedPrefsRow = await db.upsertSettings({
          project_id: null,
          user_id: authUser.userId,
          default_model_id:
            typeof body.preferences.defaultModelId === 'string' && body.preferences.defaultModelId.trim()
              ? body.preferences.defaultModelId.trim().slice(0, 80)
              : current.defaultModelId,
          ai_temperature: temp,
          custom_system_prompt:
            typeof body.preferences.customSystemPrompt === 'string'
              ? body.preferences.customSystemPrompt.slice(0, 4000)
              : current.customSystemPrompt,
          build_command:
            typeof body.preferences.buildCommand === 'string' && body.preferences.buildCommand.trim()
              ? body.preferences.buildCommand.trim().slice(0, 200)
              : current.buildCommand,
          output_directory:
            typeof body.preferences.outputDirectory === 'string' && body.preferences.outputDirectory.trim()
              ? body.preferences.outputDirectory.trim().slice(0, 120)
              : current.outputDirectory,
          editor_preferences:
            body.preferences.editorPreferences &&
            typeof body.preferences.editorPreferences === 'object' &&
            !Array.isArray(body.preferences.editorPreferences)
              ? {
                  ...current.editorPreferences,
                  ...(body.preferences.editorPreferences as Record<string, unknown>),
                }
              : current.editorPreferences,
        });
      }

      await db.logActivity({
        user_id: authUser.userId,
        action: 'profile.updated',
        resource_type: 'user_profile',
        resource_id: authUser.userId,
      });

      return {
        profile: formatProfileDto(updatedProfile),
        preferences: formatSettingsDto(updatedPrefsRow, null),
      };
    },

    async listUserProjects(
      userId: string,
      options?: { summary?: boolean }
    ): Promise<WorkspaceProjectDto[]> {
      if (options?.summary) {
        const [projects, fileSummaries, versionSummaries, allSettings, messageSummaries] =
          await Promise.all([
            db.listProjectsByUser(userId),
            db.listFileSummariesByUser
              ? db.listFileSummariesByUser(userId)
              : db.listFilesByUser(userId).then((rows) =>
                  rows.map((r) => ({ project_id: r.project_id, path: r.path }))
                ),
            db.listVersionSummariesByUser
              ? db.listVersionSummariesByUser(userId)
              : db.listVersionsByUser(userId).then((rows) =>
                  rows.map((r) => ({ project_id: r.project_id }))
                ),
            db.listSettingsByUser(userId),
            db.listMessageSummariesByUser
              ? db.listMessageSummariesByUser(userId)
              : db.listMessagesByUser(userId).then((rows) =>
                  rows.map((r) => ({ project_id: r.project_id, role: r.role }))
                ),
          ]);

        const fileCountByProject = new Map<string, number>();
        for (const f of fileSummaries) {
          fileCountByProject.set(f.project_id, (fileCountByProject.get(f.project_id) ?? 0) + 1);
        }

        const versionCountByProject = new Map<string, number>();
        for (const v of versionSummaries) {
          versionCountByProject.set(
            v.project_id,
            (versionCountByProject.get(v.project_id) ?? 0) + 1
          );
        }

        const settingsByProject = new Map<string, DbProjectSettingsRow>();
        for (const s of allSettings) {
          if (s.project_id) settingsByProject.set(s.project_id, s);
        }

        const messageCountByProject = new Map<string, number>();
        const promptCountByProject = new Map<string, number>();
        for (const m of messageSummaries) {
          messageCountByProject.set(
            m.project_id,
            (messageCountByProject.get(m.project_id) ?? 0) + 1
          );
          if (m.role === 'user') {
            promptCountByProject.set(
              m.project_id,
              (promptCountByProject.get(m.project_id) ?? 0) + 1
            );
          }
        }

        return projects.map((project) =>
          hydrateProjectDto({
            project,
            files: [],
            versions: [],
            settings: settingsByProject.get(project.id) ?? null,
            messages: [],
            fileCount: fileCountByProject.get(project.id) ?? 0,
            versionCount: versionCountByProject.get(project.id) ?? 0,
            messageCount: messageCountByProject.get(project.id) ?? 0,
            promptCount: promptCountByProject.get(project.id) ?? 0,
            hydrated: false,
          })
        );
      }

      const [projects, allFiles, allVersions, allSettings, allMessages] = await Promise.all([
        db.listProjectsByUser(userId),
        db.listFilesByUser(userId),
        db.listVersionsByUser(userId),
        db.listSettingsByUser(userId),
        db.listMessagesByUser(userId),
      ]);

      const filesByProject = new Map<string, DbProjectFileRow[]>();
      for (const f of allFiles) {
        const list = filesByProject.get(f.project_id) ?? [];
        list.push(f);
        filesByProject.set(f.project_id, list);
      }

      const versionsByProject = new Map<string, DbProjectVersionRow[]>();
      for (const v of allVersions) {
        const list = versionsByProject.get(v.project_id) ?? [];
        list.push(v);
        versionsByProject.set(v.project_id, list);
      }

      const settingsByProject = new Map<string, DbProjectSettingsRow>();
      for (const s of allSettings) {
        if (s.project_id) settingsByProject.set(s.project_id, s);
      }

      const messagesByProject = new Map<string, DbAiHistoryRow[]>();
      for (const m of allMessages) {
        const list = messagesByProject.get(m.project_id) ?? [];
        list.push(m);
        messagesByProject.set(m.project_id, list);
      }

      return projects.map((project) =>
        hydrateProjectDto({
          project,
          files: filesByProject.get(project.id) ?? [],
          versions: versionsByProject.get(project.id) ?? [],
          settings: settingsByProject.get(project.id) ?? null,
          messages: messagesByProject.get(project.id) ?? [],
          hydrated: true,
        })
      );
    },

    async getProject(projectId: string, userId: string): Promise<WorkspaceProjectDto> {
      const project = await requireOwnedProject(projectId, userId);
      return hydrateSingleProject(project, userId);
    },

    async createProject(
      authUser: { userId: string; email: string; displayName: string },
      body: {
        name?: unknown;
        description?: unknown;
        framework?: unknown;
        previewVariant?: unknown;
        branch?: unknown;
        repoName?: unknown;
        folders?: unknown;
        files?: Array<{ path?: unknown; content?: unknown; language?: unknown }>;
        settings?: {
          defaultModelId?: unknown;
          aiTemperature?: unknown;
          customSystemPrompt?: unknown;
          buildCommand?: unknown;
          outputDirectory?: unknown;
          editorPreferences?: unknown;
        };
        initialPrompt?: unknown;
      }
    ): Promise<WorkspaceProjectDto> {
      const existingProjects = await db.listProjectsByUser(authUser.userId);
      await assertCanCreateProject(authUser.userId, existingProjects.length);

      await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName,
      });

      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      if (!name) {
        throw httpError(400, 'INVALID_PROJECT_NAME', 'Project name is required.');
      }
      const description =
        typeof body.description === 'string'
          ? body.description.trim().slice(0, 2000)
          : 'Full-stack workspace scaffolded with ProjectForge AI.';
      const framework = sanitizeFramework(body.framework);
      const previewVariant = sanitizePreviewVariant(body.previewVariant);
      const slug = await ensureUniqueSlug(authUser.userId, name);
      const branch =
        typeof body.branch === 'string' && body.branch.trim()
          ? body.branch.trim().slice(0, 80)
          : 'main';
      const repoName =
        typeof body.repoName === 'string' && body.repoName.trim()
          ? body.repoName.trim().slice(0, 160)
          : null;

      const folderSet = new Set<string>();
      if (Array.isArray(body.folders)) {
        for (const f of body.folders) {
          if (typeof f === 'string' && f.trim() && f.trim() !== 'root') {
            expandFolderHierarchy(validateWorkspaceFolderPath(f), folderSet);
          }
        }
      }

      const rawFiles =
        Array.isArray(body.files) && body.files.length > 0
          ? body.files
          : buildStarterFiles(name, slug, description, framework);

      if (rawFiles.length > MAX_FILES_PER_BATCH) {
        throw httpError(400, 'TOO_MANY_FILES', `Maximum ${MAX_FILES_PER_BATCH} files allowed per project creation.`);
      }

      let totalBytes = 0;
      const preparedFiles = rawFiles.map((rf) => {
        const cleanPath = validateWorkspaceFilePath(rf.path);
        const content = typeof rf.content === 'string' ? rf.content : '';
        if (content.length > MAX_SINGLE_FILE_BYTES) {
          throw httpError(400, 'FILE_TOO_LARGE', `File "${cleanPath}" exceeds 1 MB limit.`);
        }
        totalBytes += content.length;
        if (totalBytes > MAX_BATCH_BYTES) {
          throw httpError(400, 'PAYLOAD_TOO_LARGE', 'Project files payload exceeds 4 MB limit.');
        }
        const parsed = parseFolderAndName(cleanPath);
        expandFolderHierarchy(parsed.folder, folderSet);
        return {
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language: sanitizeLanguage(rf.language, cleanPath),
          content,
          sha256: sha256Hex(content),
        };
      });

      const createdProject = await db.createProject({
        user_id: authUser.userId,
        name,
        slug,
        description,
        framework,
        status: 'Draft',
        preview_variant: previewVariant,
        preview_url: `https://${slug}.preview.projectforge.dev`,
        branch,
        repo_name: repoName,
        folders: Array.from(folderSet),
      });

      let savedFiles: DbProjectFileRow[];
      let baselineVersion: DbProjectVersionRow;
      let settingsRow: DbProjectSettingsRow;
      let savedMessages: DbAiHistoryRow[];

      try {
        savedFiles = await db.upsertFiles(
          preparedFiles.map((f) => ({
            project_id: createdProject.id,
            user_id: authUser.userId,
            ...f,
          }))
        );

        baselineVersion = await db.createVersion({
          project_id: createdProject.id,
          user_id: authUser.userId,
          label: 'v1.0 Initial Scaffold',
          summary: 'Created initial workspace starter files',
          modified_files: savedFiles.map((f) => f.path),
          files_snapshot: savedFiles.map((f) => ({
            id: f.id,
            name: f.name,
            path: f.path,
            folder: f.folder,
            language: f.language,
            content: f.content,
            updatedAt: f.updated_at,
          })),
        });

        const globalSettings = formatSettingsDto(
          await db.getSettingsForProject(null, authUser.userId),
          createdProject.id
        );
        settingsRow = await db.upsertSettings({
          project_id: createdProject.id,
          user_id: authUser.userId,
          default_model_id:
            typeof body.settings?.defaultModelId === 'string' && body.settings.defaultModelId.trim()
              ? body.settings.defaultModelId.trim().slice(0, 80)
              : globalSettings.defaultModelId,
          ai_temperature:
            typeof body.settings?.aiTemperature === 'number' && Number.isFinite(body.settings.aiTemperature)
              ? Math.min(2, Math.max(0, body.settings.aiTemperature))
              : globalSettings.aiTemperature,
          custom_system_prompt:
            typeof body.settings?.customSystemPrompt === 'string'
              ? body.settings.customSystemPrompt.slice(0, 4000)
              : globalSettings.customSystemPrompt,
          build_command:
            typeof body.settings?.buildCommand === 'string' && body.settings.buildCommand.trim()
              ? body.settings.buildCommand.trim().slice(0, 200)
              : globalSettings.buildCommand,
          output_directory:
            typeof body.settings?.outputDirectory === 'string' && body.settings.outputDirectory.trim()
              ? body.settings.outputDirectory.trim().slice(0, 120)
              : globalSettings.outputDirectory,
          editor_preferences:
            body.settings?.editorPreferences &&
            typeof body.settings.editorPreferences === 'object' &&
            !Array.isArray(body.settings.editorPreferences)
              ? (body.settings.editorPreferences as Record<string, unknown>)
              : globalSettings.editorPreferences,
        });

        const inferProvider = (modelId: string | null): string | null => {
          if (!modelId) return null;
          if (modelId.startsWith('gpt-')) return 'openai';
          if (modelId.startsWith('claude-')) return 'anthropic';
          return 'gemini';
        };

        const initialMessages: Array<{
          role: 'user' | 'assistant';
          content: string;
          provider_id: string | null;
          model_id: string | null;
          changed_files: string[];
          pending_changes: Record<string, unknown> | null;
          attachments: unknown[];
          status: 'completed' | 'failed' | 'applied' | 'rejected';
          error_message: string | null;
          error_code: string | null;
        }> = [];

        if (typeof body.initialPrompt === 'string' && body.initialPrompt.trim()) {
          initialMessages.push({
            role: 'user',
            content: body.initialPrompt.trim().slice(0, 10000),
            provider_id: inferProvider(settingsRow.default_model_id),
            model_id: settingsRow.default_model_id,
            changed_files: [],
            pending_changes: null,
            attachments: [],
            status: 'completed',
            error_message: null,
            error_code: null,
          });
        }
        initialMessages.push({
          role: 'assistant',
          content: `Initialized "${name}" (${framework}). Ask me to generate pages, components, or modify existing files.`,
          provider_id: inferProvider(settingsRow.default_model_id),
          model_id: settingsRow.default_model_id,
          changed_files: [],
          pending_changes: null,
          attachments: [],
          status: 'completed',
          error_message: null,
          error_code: null,
        });

        savedMessages = await db.replaceProjectMessages(
          createdProject.id,
          authUser.userId,
          initialMessages
        );
      } catch (setupError) {
        // Roll back the parent project row (ON DELETE CASCADE cleans up any partial child rows)
        try {
          await db.deleteProject(createdProject.id, authUser.userId);
        } catch {
          // Best-effort cleanup; preserve original setup error
        }
        throw setupError;
      }

      await db.logActivity({
        user_id: authUser.userId,
        project_id: createdProject.id,
        action: 'project.created',
        resource_type: 'project',
        resource_id: createdProject.id,
        metadata: { name, framework, fileCount: savedFiles.length },
      });

      return hydrateProjectDto({
        project: createdProject,
        files: savedFiles,
        versions: [baselineVersion],
        settings: settingsRow,
        messages: savedMessages,
        hydrated: true,
      });
    },

    async updateProject(
      projectId: string,
      userId: string,
      body: {
        name?: unknown;
        description?: unknown;
        framework?: unknown;
        status?: unknown;
        previewVariant?: unknown;
        previewUrl?: unknown;
        branch?: unknown;
        repoName?: unknown;
        folders?: unknown;
      }
    ): Promise<WorkspaceProjectDto> {
      const existing = await requireOwnedProject(projectId, userId);
      const patch: Parameters<WorkspaceDbAdapter['updateProject']>[2] = {};

      if (typeof body.name === 'string') {
        const trimmed = body.name.trim().slice(0, 100);
        if (!trimmed) throw httpError(400, 'INVALID_PROJECT_NAME', 'Project name cannot be empty.');
        patch.name = trimmed;
        if (trimmed !== existing.name) {
          const nextSlug = await ensureUniqueSlug(userId, trimmed, existing.id);
          patch.slug = nextSlug;
          const isManagedPreview =
            !existing.preview_url ||
            existing.preview_url === `https://${existing.slug}.preview.projectforge.dev` ||
            /^https:\/\/[a-z0-9-]+\.preview\.projectforge\.dev$/i.test(existing.preview_url);
          if (body.previewUrl === undefined && isManagedPreview) {
            patch.preview_url = `https://${nextSlug}.preview.projectforge.dev`;
          }
        }
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 2000);
      }
      if (body.framework !== undefined) {
        if (typeof body.framework !== 'string' || !ALLOWED_FRAMEWORKS.has(body.framework as WorkspaceFramework)) {
          throw httpError(400, 'INVALID_FRAMEWORK', 'Unsupported project framework.');
        }
        patch.framework = body.framework as WorkspaceFramework;
      }
      if (body.status !== undefined) {
        if (typeof body.status !== 'string' || !ALLOWED_STATUSES.has(body.status as WorkspaceStatus)) {
          throw httpError(400, 'INVALID_STATUS', 'Unsupported project status.');
        }
        patch.status = body.status as WorkspaceStatus;
      }
      if (body.previewVariant !== undefined) {
        patch.preview_variant = sanitizePreviewVariant(body.previewVariant);
      }
      if (typeof body.previewUrl === 'string') {
        patch.preview_url = body.previewUrl.trim().slice(0, 400);
      }
      if (typeof body.branch === 'string' && body.branch.trim()) {
        patch.branch = body.branch.trim().slice(0, 80);
      }
      if (body.repoName !== undefined) {
        patch.repo_name =
          typeof body.repoName === 'string' && body.repoName.trim()
            ? body.repoName.trim().slice(0, 160)
            : null;
      }
      if (Array.isArray(body.folders)) {
        const folderSet = new Set<string>();
        for (const f of body.folders) {
          if (typeof f === 'string' && f.trim() && f.trim() !== 'root') {
            expandFolderHierarchy(validateWorkspaceFolderPath(f), folderSet);
          }
        }
        patch.folders = Array.from(folderSet);
      }

      const updated =
        Object.keys(patch).length > 0
          ? await db.updateProject(existing.id, userId, patch)
          : existing;

      await db.logActivity({
        user_id: userId,
        project_id: existing.id,
        action: 'project.updated',
        resource_type: 'project',
        resource_id: existing.id,
      });

      return hydrateSingleProject(updated, userId);
    },

    async deleteProject(projectId: string, userId: string): Promise<{ ok: true; deletedId: string }> {
      const existing = await requireOwnedProject(projectId, userId);
      await db.deleteProject(existing.id, userId);
      await db.logActivity({
        user_id: userId,
        action: 'project.deleted',
        resource_type: 'project',
        resource_id: existing.id,
        metadata: { name: existing.name },
      });
      return { ok: true, deletedId: existing.id };
    },

    async upsertSingleFile(
      projectId: string,
      userId: string,
      body: { path?: unknown; content?: unknown; language?: unknown }
    ) {
      const project = await requireOwnedProject(projectId, userId);
      const cleanPath = validateWorkspaceFilePath(body.path);
      const content = typeof body.content === 'string' ? body.content : '';
      if (content.length > MAX_SINGLE_FILE_BYTES) {
        throw httpError(400, 'FILE_TOO_LARGE', 'File content exceeds 1 MB limit.');
      }

      const parsed = parseFolderAndName(cleanPath);
      const language = sanitizeLanguage(body.language, cleanPath);

      const folderSet = new Set<string>(Array.isArray(project.folders) ? project.folders : []);
      expandFolderHierarchy(parsed.folder, folderSet);

      const [saved] = await db.upsertFiles([
        {
          project_id: project.id,
          user_id: userId,
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language,
          content,
          sha256: sha256Hex(content),
        },
      ]);

      await db.updateProject(project.id, userId, { folders: Array.from(folderSet) });

      return {
        file: formatFileDto(saved),
        folders: Array.from(folderSet),
      };
    },

    async saveFilesBatch(
      projectId: string,
      userId: string,
      body: {
        files?: Array<{ path?: unknown; content?: unknown; language?: unknown }>;
        deletedPaths?: unknown[];
        folders?: unknown[];
        createVersionSnapshot?: unknown;
        snapshotLabel?: unknown;
        snapshotSummary?: unknown;
        status?: unknown;
      }
    ) {
      const project = await requireOwnedProject(projectId, userId);
      const incomingFiles = Array.isArray(body.files) ? body.files : [];
      const incomingDeletes = Array.isArray(body.deletedPaths) ? body.deletedPaths : [];

      if (incomingFiles.length > MAX_FILES_PER_BATCH) {
        throw httpError(400, 'TOO_MANY_FILES', `Batch save limited to ${MAX_FILES_PER_BATCH} files.`);
      }

      const folderSet = new Set<string>(Array.isArray(project.folders) ? project.folders : []);
      if (Array.isArray(body.folders)) {
        for (const f of body.folders) {
          if (typeof f === 'string' && f.trim() && f.trim() !== 'root') {
            expandFolderHierarchy(validateWorkspaceFolderPath(f), folderSet);
          }
        }
      }

      let totalBytes = 0;
      const upsertRows: Parameters<WorkspaceDbAdapter['upsertFiles']>[0] = [];
      for (const item of incomingFiles) {
        const cleanPath = validateWorkspaceFilePath(item.path);
        const content = typeof item.content === 'string' ? item.content : '';
        if (content.length > MAX_SINGLE_FILE_BYTES) {
          throw httpError(400, 'FILE_TOO_LARGE', `File "${cleanPath}" exceeds 1 MB limit.`);
        }
        totalBytes += content.length;
        if (totalBytes > MAX_BATCH_BYTES) {
          throw httpError(400, 'PAYLOAD_TOO_LARGE', 'Batch file save exceeds 4 MB limit.');
        }
        const parsed = parseFolderAndName(cleanPath);
        expandFolderHierarchy(parsed.folder, folderSet);
        upsertRows.push({
          project_id: project.id,
          user_id: userId,
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language: sanitizeLanguage(item.language, cleanPath),
          content,
          sha256: sha256Hex(content),
        });
      }

      const cleanDeletes = incomingDeletes.map((p) => validateWorkspaceFilePath(p));
      if (cleanDeletes.length > 0) {
        await db.deleteFilesByPaths(project.id, userId, cleanDeletes);
      }

      if (upsertRows.length > 0) {
        await db.upsertFiles(upsertRows);
      }

      const projectPatch: Parameters<WorkspaceDbAdapter['updateProject']>[2] = {
        folders: Array.from(folderSet),
      };
      if (typeof body.status === 'string' && ALLOWED_STATUSES.has(body.status as WorkspaceStatus)) {
        projectPatch.status = body.status as WorkspaceStatus;
      }
      const updatedProject = await db.updateProject(project.id, userId, projectPatch);

      const allCurrentFiles = await db.listFilesByProject(project.id, userId);
      let createdVersion: DbProjectVersionRow | null = null;
      if (body.createVersionSnapshot === true) {
        const existingVersions = await db.listVersionsByProject(project.id, userId);
        const modifiedPaths = [
          ...upsertRows.map((r) => r.path),
          ...cleanDeletes,
        ];
        const label =
          typeof body.snapshotLabel === 'string' && body.snapshotLabel.trim()
            ? body.snapshotLabel.trim().slice(0, 120)
            : `v1.${existingVersions.length} Saved`;
        const summary =
          typeof body.snapshotSummary === 'string' && body.snapshotSummary.trim()
            ? body.snapshotSummary.trim().slice(0, 500)
            : `Saved ${modifiedPaths.length || allCurrentFiles.length} file(s)`;

        createdVersion = await db.createVersion({
          project_id: project.id,
          user_id: userId,
          label,
          summary,
          modified_files: modifiedPaths,
          files_snapshot: allCurrentFiles.map((f) => ({
            id: f.id,
            name: f.name,
            path: f.path,
            folder: f.folder,
            language: f.language,
            content: f.content,
            updatedAt: f.updated_at,
          })),
        });
      }

      const hydrated = await hydrateSingleProject(updatedProject, userId);
      return {
        project: hydrated,
        savedPaths: upsertRows.map((r) => r.path),
        deletedPaths: cleanDeletes,
        version: createdVersion ? formatVersionDto(createdVersion) : null,
      };
    },

    async renameProjectFile(
      projectId: string,
      userId: string,
      body: { oldPath?: unknown; newPath?: unknown }
    ) {
      const project = await requireOwnedProject(projectId, userId);
      const oldPath = validateWorkspaceFilePath(body.oldPath);
      const newPath = validateWorkspaceFilePath(body.newPath);

      const files = await db.listFilesByProject(project.id, userId);
      const source = files.find((f) => f.path === oldPath);
      if (!source) {
        throw httpError(404, 'FILE_NOT_FOUND', `File "${oldPath}" not found.`);
      }
      if (oldPath !== newPath && files.some((f) => f.path === newPath)) {
        throw httpError(409, 'FILE_EXISTS', `A file already exists at "${newPath}".`);
      }

      const parsed = parseFolderAndName(newPath);
      const newLang = detectLanguage(newPath);
      const folderSet = new Set<string>(Array.isArray(project.folders) ? project.folders : []);
      expandFolderHierarchy(parsed.folder, folderSet);

      const renamed = await db.renameFile({
        projectId: project.id,
        userId,
        oldPath,
        newPath,
        newName: parsed.name,
        newFolder: parsed.folder,
        newLanguage: newLang,
      });
      if (!renamed) {
        throw httpError(404, 'FILE_NOT_FOUND', `File "${oldPath}" could not be renamed.`);
      }

      await db.updateProject(project.id, userId, { folders: Array.from(folderSet) });

      return {
        file: formatFileDto(renamed),
        folders: Array.from(folderSet),
      };
    },

    async deleteProjectFile(projectId: string, userId: string, rawPath: unknown) {
      const project = await requireOwnedProject(projectId, userId);
      const filePath = validateWorkspaceFilePath(rawPath);
      const deleted = await db.deleteFile(project.id, userId, filePath);
      if (!deleted) {
        throw httpError(404, 'FILE_NOT_FOUND', `File "${filePath}" not found.`);
      }
      await db.updateProject(project.id, userId, {});
      await db.logActivity({
        user_id: userId,
        project_id: project.id,
        action: 'file.deleted',
        resource_type: 'project_file',
        metadata: { path: filePath },
      });
      return { ok: true, deletedPath: filePath };
    },

    async createProjectFolder(projectId: string, userId: string, rawFolderPath: unknown) {
      const project = await requireOwnedProject(projectId, userId);
      const folderPath = validateWorkspaceFolderPath(rawFolderPath);
      const folderSet = new Set<string>(Array.isArray(project.folders) ? project.folders : []);
      expandFolderHierarchy(folderPath, folderSet);
      const nextFolders = Array.from(folderSet);
      await db.updateProject(project.id, userId, { folders: nextFolders });
      return { folders: nextFolders };
    },

    async renameProjectFolder(
      projectId: string,
      userId: string,
      body: { oldFolderPath?: unknown; newFolderPath?: unknown }
    ) {
      const project = await requireOwnedProject(projectId, userId);
      const oldFolder = validateWorkspaceFolderPath(body.oldFolderPath);
      const newFolder = validateWorkspaceFolderPath(body.newFolderPath);

      const existingFolders = Array.isArray(project.folders) ? project.folders : [];
      const nextFolderSet = new Set<string>();
      for (const f of existingFolders) {
        if (f === oldFolder || f.startsWith(`${oldFolder}/`)) {
          const suffix = f.slice(oldFolder.length);
          expandFolderHierarchy(`${newFolder}${suffix}`, nextFolderSet);
        } else {
          expandFolderHierarchy(f, nextFolderSet);
        }
      }
      expandFolderHierarchy(newFolder, nextFolderSet);

      const files = await db.listFilesByProject(project.id, userId);
      const affected = files.filter((f) => f.path.startsWith(`${oldFolder}/`));
      for (const file of affected) {
        const nextFilePath = `${newFolder}${file.path.slice(oldFolder.length)}`;
        if (files.some((other) => other.path === nextFilePath && other.id !== file.id)) {
          throw httpError(409, 'FILE_EXISTS', `Destination path collision at "${nextFilePath}".`);
        }
      }

      for (const file of affected) {
        const nextFilePath = `${newFolder}${file.path.slice(oldFolder.length)}`;
        const parsed = parseFolderAndName(nextFilePath);
        await db.renameFile({
          projectId: project.id,
          userId,
          oldPath: file.path,
          newPath: nextFilePath,
          newName: parsed.name,
          newFolder: parsed.folder,
          newLanguage: sanitizeLanguage(file.language, nextFilePath),
        });
      }

      const nextFolders = Array.from(nextFolderSet);
      const updated = await db.updateProject(project.id, userId, { folders: nextFolders });
      return hydrateSingleProject(updated, userId);
    },

    async deleteProjectFolder(
      projectId: string,
      userId: string,
      body: { folderPath?: unknown; deleteFiles?: unknown }
    ) {
      const project = await requireOwnedProject(projectId, userId);
      const folderPath = validateWorkspaceFolderPath(body.folderPath);
      const deleteFiles = Boolean(body.deleteFiles ?? true);

      const files = await db.listFilesByProject(project.id, userId);
      const childPaths = files
        .filter((f) => f.path.startsWith(`${folderPath}/`))
        .map((f) => f.path);

      if (childPaths.length > 0 && !deleteFiles) {
        throw httpError(
          409,
          'FOLDER_NOT_EMPTY',
          'Folder still contains files. Confirm recursive deletion or move files first.'
        );
      }

      if (childPaths.length > 0 && deleteFiles) {
        await db.deleteFilesByPaths(project.id, userId, childPaths);
      }

      const nextFolders = (Array.isArray(project.folders) ? project.folders : []).filter(
        (f) => f !== folderPath && !f.startsWith(`${folderPath}/`)
      );
      const updated = await db.updateProject(project.id, userId, { folders: nextFolders });
      return hydrateSingleProject(updated, userId);
    },

    async listProjectVersions(projectId: string, userId: string): Promise<WorkspaceProjectVersionDto[]> {
      const project = await requireOwnedProject(projectId, userId);
      const rows = await db.listVersionsByProject(project.id, userId);
      return rows.map(formatVersionDto);
    },

    async createProjectVersion(
      projectId: string,
      userId: string,
      body: {
        label?: unknown;
        summary?: unknown;
        modifiedFiles?: unknown;
        files?: Array<{ path?: unknown; content?: unknown; language?: unknown }>;
      }
    ): Promise<WorkspaceProjectVersionDto> {
      const project = await requireOwnedProject(projectId, userId);
      const existingVersions = await db.listVersionsByProject(project.id, userId);

      let snapshotFiles: NonNullable<DbProjectVersionRow['files_snapshot']>;
      if (Array.isArray(body.files) && body.files.length > 0) {
        if (body.files.length > MAX_FILES_PER_BATCH) {
          throw httpError(400, 'TOO_MANY_FILES', `Snapshot limited to ${MAX_FILES_PER_BATCH} files.`);
        }
        let totalBytes = 0;
        snapshotFiles = body.files.map((item) => {
          const cleanPath = validateWorkspaceFilePath(item.path);
          const content = typeof item.content === 'string' ? item.content : '';
          totalBytes += content.length;
          if (totalBytes > MAX_BATCH_BYTES) {
            throw httpError(400, 'PAYLOAD_TOO_LARGE', 'Snapshot exceeds 4 MB limit.');
          }
          const parsed = parseFolderAndName(cleanPath);
          return {
            name: parsed.name,
            path: cleanPath,
            folder: parsed.folder,
            language: sanitizeLanguage(item.language, cleanPath),
            content,
            updatedAt: new Date().toISOString(),
          };
        });
      } else {
        const currentFiles = await db.listFilesByProject(project.id, userId);
        snapshotFiles = currentFiles.map((f) => ({
          id: f.id,
          name: f.name,
          path: f.path,
          folder: f.folder,
          language: f.language,
          content: f.content,
          updatedAt: f.updated_at,
        }));
      }

      const modifiedFiles = Array.isArray(body.modifiedFiles)
        ? body.modifiedFiles.filter((m): m is string => typeof m === 'string')
        : [];

      const created = await db.createVersion({
        project_id: project.id,
        user_id: userId,
        label:
          typeof body.label === 'string' && body.label.trim()
            ? body.label.trim().slice(0, 120)
            : `v1.${existingVersions.length} Snapshot`,
        summary:
          typeof body.summary === 'string' && body.summary.trim()
            ? body.summary.trim().slice(0, 500)
            : 'Manual checkpoint saved from workspace',
        modified_files: modifiedFiles,
        files_snapshot: snapshotFiles,
      });

      await db.logActivity({
        user_id: userId,
        project_id: project.id,
        action: 'project.version_created',
        resource_type: 'project_version',
        resource_id: created.id,
        metadata: { label: created.label },
      });

      return formatVersionDto(created);
    },

    async restoreProjectVersion(projectId: string, versionIdRaw: string, userId: string) {
      const project = await requireOwnedProject(projectId, userId);
      const versionId = assertValidUuid(versionIdRaw, 'versionId');

      const targetVersion = await db.getVersionById(project.id, versionId, userId);
      if (!targetVersion) {
        throw httpError(404, 'VERSION_NOT_FOUND', 'Version snapshot not found for this project.');
      }

      const snapshotRaw = Array.isArray(targetVersion.files_snapshot)
        ? targetVersion.files_snapshot
        : [];
      const currentFiles = await db.listFilesByProject(project.id, userId);
      const targetPaths = new Set<string>();
      const folderSet = new Set<string>();

      const upsertRows: Parameters<WorkspaceDbAdapter['upsertFiles']>[0] = [];
      for (const sf of snapshotRaw) {
        const cleanPath = validateWorkspaceFilePath(sf.path);
        const content = typeof sf.content === 'string' ? sf.content : '';
        const parsed = parseFolderAndName(cleanPath);
        expandFolderHierarchy(parsed.folder, folderSet);
        targetPaths.add(cleanPath);
        upsertRows.push({
          project_id: project.id,
          user_id: userId,
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language: sanitizeLanguage(sf.language, cleanPath),
          content,
          sha256: sha256Hex(content),
        });
      }

      const pathsToRemove = currentFiles
        .filter((f) => !targetPaths.has(f.path))
        .map((f) => f.path);

      if (pathsToRemove.length > 0) {
        await db.deleteFilesByPaths(project.id, userId, pathsToRemove);
      }
      if (upsertRows.length > 0) {
        await db.upsertFiles(upsertRows);
      }

      const updatedProject = await db.updateProject(project.id, userId, {
        folders: Array.from(folderSet),
      });

      const allVersions = await db.listVersionsByProject(project.id, userId);
      const checkpoint = await db.createVersion({
        project_id: project.id,
        user_id: userId,
        label: `v1.${allVersions.length} Restored`,
        summary: `Restored from ${targetVersion.label}`,
        modified_files: Array.isArray(targetVersion.modified_files)
          ? targetVersion.modified_files
          : upsertRows.map((r) => r.path),
        files_snapshot: snapshotRaw,
      });

      await db.logActivity({
        user_id: userId,
        project_id: project.id,
        action: 'project.version_restored',
        resource_type: 'project_version',
        resource_id: targetVersion.id,
        metadata: { restoredLabel: targetVersion.label },
      });

      return {
        project: await hydrateSingleProject(updatedProject, userId),
        restoredVersion: formatVersionDto(checkpoint),
      };
    },

    async getProjectSettings(projectId: string, userId: string): Promise<WorkspaceProjectSettingsDto> {
      const project = await requireOwnedProject(projectId, userId);
      const row = await db.getSettingsForProject(project.id, userId);
      return formatSettingsDto(row, project.id);
    },

    async updateProjectSettings(
      projectId: string,
      userId: string,
      body: {
        defaultModelId?: unknown;
        aiTemperature?: unknown;
        customSystemPrompt?: unknown;
        buildCommand?: unknown;
        outputDirectory?: unknown;
        editorPreferences?: unknown;
      }
    ): Promise<WorkspaceProjectSettingsDto> {
      const project = await requireOwnedProject(projectId, userId);
      const current = formatSettingsDto(
        await db.getSettingsForProject(project.id, userId),
        project.id
      );

      const aiTemp =
        typeof body.aiTemperature === 'number' && Number.isFinite(body.aiTemperature)
          ? Math.min(2, Math.max(0, body.aiTemperature))
          : current.aiTemperature;

      const saved = await db.upsertSettings({
        project_id: project.id,
        user_id: userId,
        default_model_id:
          typeof body.defaultModelId === 'string' && body.defaultModelId.trim()
            ? body.defaultModelId.trim().slice(0, 80)
            : current.defaultModelId,
        ai_temperature: aiTemp,
        custom_system_prompt:
          body.customSystemPrompt === null
            ? null
            : typeof body.customSystemPrompt === 'string'
              ? body.customSystemPrompt.slice(0, 4000)
              : current.customSystemPrompt,
        build_command:
          typeof body.buildCommand === 'string' && body.buildCommand.trim()
            ? body.buildCommand.trim().slice(0, 200)
            : current.buildCommand,
        output_directory:
          typeof body.outputDirectory === 'string' && body.outputDirectory.trim()
            ? body.outputDirectory.trim().slice(0, 120)
            : current.outputDirectory,
        editor_preferences:
          body.editorPreferences &&
          typeof body.editorPreferences === 'object' &&
          !Array.isArray(body.editorPreferences)
            ? {
                ...current.editorPreferences,
                ...(body.editorPreferences as Record<string, unknown>),
              }
            : current.editorPreferences,
      });

      return formatSettingsDto(saved, project.id);
    },

    async syncProjectMessages(
      projectId: string,
      userId: string,
      messagesInput: unknown
    ): Promise<WorkspaceMessageDto[]> {
      const project = await requireOwnedProject(projectId, userId);
      if (!Array.isArray(messagesInput)) {
        throw httpError(400, 'INVALID_MESSAGES', 'messages must be an array.');
      }
      const trimmed = messagesInput.slice(-100);
      const inferProvider = (modelId: string | null): string | null => {
        if (!modelId) return null;
        if (modelId.startsWith('gpt-')) return 'openai';
        if (modelId.startsWith('claude-')) return 'anthropic';
        return 'gemini';
      };
      const baseMs = Date.now();
      const seenIds = new Set<string>();
      const formatted = trimmed
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m, index) => {
          const role = m.role === 'user' ? ('user' as const) : m.role === 'assistant' ? ('assistant' as const) : null;
          if (!role) {
            throw httpError(400, 'INVALID_MESSAGE_ROLE', 'Message role must be "user" or "assistant".');
          }

          let pending: Record<string, unknown> | null = null;
          if (m.pendingChanges && typeof m.pendingChanges === 'object' && !Array.isArray(m.pendingChanges)) {
            const rawPending = m.pendingChanges as Record<string, unknown>;
            const pendingMode = rawPending.mode === 'create' || rawPending.mode === 'edit' ? rawPending.mode : 'edit';
            const pendingSummary = typeof rawPending.summary === 'string' ? rawPending.summary.slice(0, 300) : 'File changes';
            const rawOps = Array.isArray(rawPending.operations) ? rawPending.operations : [];
            const validatedOps: Array<{ action: 'upsert' | 'delete'; path: string; language?: string; content?: string }> = [];

            for (const op of rawOps) {
              if (!op || typeof op !== 'object') continue;
              const opObj = op as Record<string, unknown>;
              const action = opObj.action === 'delete' ? ('delete' as const) : opObj.action === 'upsert' ? ('upsert' as const) : null;
              const pathStr = typeof opObj.path === 'string' ? opObj.path : '';
              if (!action || !pathStr || !assertSafeFilePath(pathStr)) {
                throw httpError(400, 'INVALID_FILE_PATH', `Invalid or unsafe file path in message pendingChanges: "${pathStr}".`);
              }
              const language = typeof opObj.language === 'string' ? opObj.language.slice(0, 40) : undefined;
              const content = typeof opObj.content === 'string' ? opObj.content.slice(0, 200_000) : '';
              if (content.length > MAX_SINGLE_FILE_BYTES) {
                throw httpError(400, 'FILE_TOO_LARGE', `File "${pathStr}" in pending changes exceeds 1 MB limit.`);
              }
              validatedOps.push({
                action,
                path: pathStr.trim().replace(/\\/g, '/'),
                ...(language ? { language } : {}),
                ...(action === 'upsert' ? { content } : {}),
              });
            }

            const rawStatus = rawPending.status;
            const pendingStatus =
              rawStatus === 'applied' || rawStatus === 'rejected' || rawStatus === 'pending'
                ? rawStatus
                : 'pending';

            pending = {
              mode: pendingMode,
              summary: pendingSummary,
              operations: validatedOps,
              status: pendingStatus,
            };
          }

          const pendingStatus = pending?.status;
          const statusInput = typeof m.status === 'string' ? m.status : undefined;
          const status =
            m.error
              ? ('failed' as const)
              : statusInput === 'applied' || statusInput === 'rejected' || statusInput === 'completed' || statusInput === 'failed'
                ? statusInput
                : pendingStatus === 'applied'
                  ? ('applied' as const)
                  : pendingStatus === 'rejected'
                    ? ('rejected' as const)
                    : ('completed' as const);

          const modelId = typeof m.modelId === 'string' ? m.modelId.slice(0, 80) : null;
          const providerId =
            typeof m.providerId === 'string' && m.providerId.trim()
              ? m.providerId.trim().slice(0, 40)
              : inferProvider(modelId);
          const candidateId = isValidUuid(m.id) ? String(m.id).trim() : '';
          const id = candidateId && !seenIds.has(candidateId) ? candidateId : crypto.randomUUID();
          seenIds.add(id);

          // Client-supplied metadata validation & clamping (preventing unauthorized billing/credit manipulation)
          const tokensInput =
            typeof m.tokensInput === 'number' && Number.isFinite(m.tokensInput)
              ? Math.max(0, Math.min(100_000, Math.floor(m.tokensInput)))
              : 0;
          const tokensOutput =
            typeof m.tokensOutput === 'number' && Number.isFinite(m.tokensOutput)
              ? Math.max(0, Math.min(100_000, Math.floor(m.tokensOutput)))
              : 0;
          // Client-supplied creditsUsed must never be trusted as authoritative billing/usage
          const creditsUsed = 0;

          return {
            id,
            role,
            content: typeof m.content === 'string' ? m.content.slice(0, 50000) : '',
            provider_id: providerId,
            model_id: modelId,
            changed_files: Array.isArray(m.changedFiles)
              ? m.changedFiles.filter((f): f is string => typeof f === 'string').slice(0, 100)
              : [],
            pending_changes: pending,
            attachments: Array.isArray(m.attachments) ? m.attachments.slice(0, 10) : [],
            tokens_input: tokensInput,
            tokens_output: tokensOutput,
            credits_used: creditsUsed,
            status,
            error_message: typeof m.error === 'string' ? m.error.slice(0, 500) : null,
            error_code: typeof m.errorCode === 'string' ? m.errorCode.slice(0, 80) : null,
            created_at: new Date(baseMs + index).toISOString(),
          };
        });

      const saved = await db.replaceProjectMessages(project.id, userId, formatted);
      return saved.map(formatMessageDto);
    },

    async importLocalProjects(
      authUser: { userId: string; email: string; displayName: string },
      body: {
        projects?: Array<{
          localId?: unknown;
          name?: unknown;
          description?: unknown;
          framework?: unknown;
          previewVariant?: unknown;
          branch?: unknown;
          repoName?: unknown;
          folders?: unknown;
          files?: Array<{ path?: unknown; content?: unknown; language?: unknown }>;
          versions?: Array<{
            label?: unknown;
            summary?: unknown;
            modifiedFiles?: unknown;
            filesSnapshot?: Array<{ path?: unknown; content?: unknown; language?: unknown }>;
          }>;
          messages?: unknown;
        }>;
      }
    ) {
      if (!Array.isArray(body.projects) || body.projects.length === 0) {
        throw httpError(400, 'INVALID_IMPORT_PAYLOAD', 'Provide at least one local project to import.');
      }
      if (body.projects.length > 25) {
        throw httpError(400, 'TOO_MANY_PROJECTS', 'Cannot import more than 25 local projects at once.');
      }

      const profileRow = await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName,
      });
      const currentPrefs =
        profileRow.ui_preferences && typeof profileRow.ui_preferences === 'object'
          ? { ...profileRow.ui_preferences }
          : {};
      const importedMap =
        currentPrefs.importedLocalProjects &&
        typeof currentPrefs.importedLocalProjects === 'object' &&
        !Array.isArray(currentPrefs.importedLocalProjects)
          ? { ...(currentPrefs.importedLocalProjects as Record<string, { projectId: string; importedAt: string }>) }
          : {};

      const existingProjects = await db.listProjectsByUser(authUser.userId);
      const existingIds = new Set(existingProjects.map((p) => p.id));

      const importedProjects: WorkspaceProjectDto[] = [];
      const skippedLocalIds: string[] = [];
      const failedProjects: Array<{ localId: string; name: string; error: string }> = [];

      let currentCount = existingProjects.length;

      for (const item of body.projects) {
        const localId = typeof item.localId === 'string' && item.localId.trim() ? item.localId.trim() : '';
        const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 100) : 'Imported Project';

        if (localId && importedMap[localId] && existingIds.has(importedMap[localId].projectId)) {
          skippedLocalIds.push(localId);
          continue;
        }

        try {
          await assertCanCreateProject(authUser.userId, currentCount);
        } catch (quotaErr) {
          if (isBillingMaintenanceError(quotaErr)) {
            throw quotaErr;
          }
          failedProjects.push({
            localId: localId || name,
            name,
            error: quotaErr instanceof Error ? quotaErr.message : 'Project quota exceeded.',
          });
          continue;
        }

        try {
          const created = await this.createProject(authUser, {
            name,
            description: item.description,
            framework: item.framework,
            previewVariant: item.previewVariant,
            branch: item.branch,
            repoName: item.repoName,
            folders: item.folders,
            files: item.files,
          });

          // Preserve historical versions from local project if supplied
          if (Array.isArray(item.versions) && item.versions.length > 0) {
            for (const ver of item.versions.slice(0, 20).reverse()) {
              if (!ver || typeof ver !== 'object') continue;
              const snap = Array.isArray(ver.filesSnapshot) ? ver.filesSnapshot : [];
              await this.createProjectVersion(created.id, authUser.userId, {
                label: ver.label,
                summary: ver.summary,
                modifiedFiles: ver.modifiedFiles,
                files: snap.length > 0 ? snap : undefined,
              });
            }
          }

          if (Array.isArray(item.messages) && item.messages.length > 0) {
            await this.syncProjectMessages(created.id, authUser.userId, item.messages);
          }

          const fullProject = await this.getProject(created.id, authUser.userId);
          importedProjects.push(fullProject);
          currentCount++;
          existingIds.add(created.id);

          if (localId) {
            importedMap[localId] = {
              projectId: created.id,
              importedAt: new Date().toISOString(),
            };
          }
        } catch (err) {
          failedProjects.push({
            localId: localId || name,
            name,
            error: err instanceof Error ? err.message : 'Failed to import project.',
          });
        }
      }

      if (importedProjects.length > 0) {
        currentPrefs.importedLocalProjects = importedMap;
        await db.updateProfile(authUser.userId, { ui_preferences: currentPrefs });
        await db.logActivity({
          user_id: authUser.userId,
          action: 'projects.imported_local',
          resource_type: 'project',
          metadata: {
            importedCount: importedProjects.length,
            skippedCount: skippedLocalIds.length,
          },
        });
      }

      return {
        importedProjects,
        skippedLocalIds,
        failedProjects,
        importedLocalProjects: importedMap,
      };
    },
  };
}

export type WorkspaceService = ReturnType<typeof createWorkspaceService>;
