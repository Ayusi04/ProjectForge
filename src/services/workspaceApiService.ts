import { authorizedFetch } from './authClientService';
import { formatIsoDisplayTime } from './fileService';
import type {
  AIModelId,
  ChatMessage,
  FileLanguage,
  Project,
  ProjectFile,
  ProjectFramework,
  ProjectSettingsConfig,
  ProjectStatus,
  ProjectVersion,
  WorkspaceUiPreferences,
} from '../types';

export interface WorkspaceUserProfileResponse {
  profile: {
    id: string;
    email: string;
    displayName: string;
    roleTitle: string;
    organization: string;
    avatarUrl: string;
    appRole: 'user' | 'admin' | 'super_admin';
    planTier: 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';
    uiPreferences: WorkspaceUiPreferences;
    importedLocalProjects: Record<string, { projectId: string; importedAt: string }>;
    updatedAt: string;
  };
  preferences: ProjectSettingsConfig;
}

export class WorkspaceApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'WorkspaceApiError';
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
    throw new WorkspaceApiError(
      payload?.error || `${fallbackMessage} (${res.status})`,
      res.status,
      payload?.code || 'WORKSPACE_API_ERROR'
    );
  }
  return payload as T;
}

export function normalizeServerProject(raw: Project): Project {
  const files: ProjectFile[] = Array.isArray(raw.files)
    ? raw.files.map((f) => ({
        ...f,
        savedContent: f.savedContent ?? f.content,
        modified: Boolean(f.modified),
        updatedAt: formatIsoDisplayTime(f.updatedAt),
      }))
    : [];

  const versions: ProjectVersion[] = Array.isArray(raw.versions)
    ? raw.versions.map((v) => ({
        ...v,
        createdAt: formatIsoDisplayTime(v.createdAt),
        modifiedFiles: Array.isArray(v.modifiedFiles) ? v.modifiedFiles : [],
        filesSnapshot: Array.isArray(v.filesSnapshot) ? v.filesSnapshot : [],
      }))
    : [];

  const messages: ChatMessage[] = Array.isArray(raw.messages)
    ? raw.messages.map((m) => ({
        ...m,
        aborted:
          m.aborted ??
          (m.status === 'aborted' || m.errorCode === 'STREAM_ABORTED' ? true : undefined),
        timestamp: formatIsoDisplayTime(m.timestamp),
      }))
    : [];

  return {
    ...raw,
    updatedAtIso: raw.updatedAt,
    updatedAt: formatIsoDisplayTime(raw.updatedAt),
    folders: Array.isArray(raw.folders) ? raw.folders : [],
    files,
    versions,
    messages,
    fileCount: typeof raw.fileCount === 'number' ? raw.fileCount : files.length,
    versionCount: typeof raw.versionCount === 'number' ? raw.versionCount : versions.length,
    messageCount: typeof raw.messageCount === 'number' ? raw.messageCount : messages.length,
    promptCount:
      typeof raw.promptCount === 'number'
        ? raw.promptCount
        : messages.filter((m) => m.role === 'user').length,
    hydrated: raw.hydrated ?? true,
  };
}

export async function fetchUserProfileApi(): Promise<WorkspaceUserProfileResponse> {
  const res = await authorizedFetch('/api/profile');
  return parseJsonOrThrow<WorkspaceUserProfileResponse>(res, 'Failed to load profile');
}

export async function updateUserProfileApi(patch: {
  displayName?: string;
  roleTitle?: string;
  organization?: string;
  avatarUrl?: string;
  uiPreferences?: WorkspaceUiPreferences;
  preferences?: Partial<ProjectSettingsConfig>;
}): Promise<WorkspaceUserProfileResponse> {
  const res = await authorizedFetch('/api/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow<WorkspaceUserProfileResponse>(res, 'Failed to update profile');
}

export async function fetchProjectsApi(options?: { summary?: boolean }): Promise<Project[]> {
  const url = options?.summary ? '/api/projects?summary=1' : '/api/projects';
  const res = await authorizedFetch(url);
  const data = await parseJsonOrThrow<{ projects: Project[] }>(res, 'Failed to load projects');
  return (data.projects ?? []).map(normalizeServerProject);
}

export async function fetchProjectByIdApi(projectId: string): Promise<Project> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}`);
  const data = await parseJsonOrThrow<{ project: Project }>(res, 'Failed to load project');
  return normalizeServerProject({ ...data.project, hydrated: true });
}

export async function createProjectApi(input: {
  name: string;
  description: string;
  framework: ProjectFramework;
  previewVariant?: Project['previewVariant'];
  branch?: string;
  repoName?: string;
  folders?: string[];
  files?: Array<{ path: string; content: string; language?: FileLanguage }>;
  initialPrompt?: string;
  settings?: Partial<ProjectSettingsConfig>;
}): Promise<Project> {
  const res = await authorizedFetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ project: Project }>(res, 'Failed to create project');
  return normalizeServerProject(data.project);
}

export async function updateProjectApi(
  projectId: string,
  patch: Partial<{
    name: string;
    description: string;
    framework: ProjectFramework;
    status: ProjectStatus;
    previewVariant: Project['previewVariant'];
    previewUrl: string;
    branch: string;
    repoName: string | null;
    folders: string[];
  }>
): Promise<Project> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ project: Project }>(res, 'Failed to update project');
  return normalizeServerProject(data.project);
}

export async function deleteProjectApi(projectId: string): Promise<{ ok: true; deletedId: string }> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow<{ ok: true; deletedId: string }>(res, 'Failed to delete project');
}

export async function upsertProjectFileApi(
  projectId: string,
  file: { path: string; content: string; language?: FileLanguage }
): Promise<{ file: ProjectFile; folders: string[] }> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(file),
  });
  const data = await parseJsonOrThrow<{ file: ProjectFile; folders: string[] }>(
    res,
    'Failed to save file'
  );
  return {
    file: {
      ...data.file,
      savedContent: data.file.savedContent ?? data.file.content,
      modified: false,
      updatedAt: formatIsoDisplayTime(data.file.updatedAt),
    },
    folders: data.folders ?? [],
  };
}

export async function saveProjectFilesBatchApi(
  projectId: string,
  payload: {
    files?: Array<{ path: string; content: string; language?: FileLanguage }>;
    deletedPaths?: string[];
    folders?: string[];
    createVersionSnapshot?: boolean;
    snapshotLabel?: string;
    snapshotSummary?: string;
    status?: ProjectStatus;
  }
): Promise<{ project: Project; version: ProjectVersion | null }> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/files/batch`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ project: Project; version: ProjectVersion | null }>(
    res,
    'Failed to save project files'
  );
  return {
    project: normalizeServerProject(data.project),
    version: data.version
      ? {
          ...data.version,
          createdAt: formatIsoDisplayTime(data.version.createdAt),
        }
      : null,
  };
}

export async function renameProjectFileApi(
  projectId: string,
  oldPath: string,
  newPath: string
): Promise<{ file: ProjectFile; folders: string[] }> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/files/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPath, newPath }),
  });
  const data = await parseJsonOrThrow<{ file: ProjectFile; folders: string[] }>(
    res,
    'Failed to rename file'
  );
  return {
    file: {
      ...data.file,
      savedContent: data.file.savedContent ?? data.file.content,
      modified: false,
      updatedAt: formatIsoDisplayTime(data.file.updatedAt),
    },
    folders: data.folders ?? [],
  };
}

export async function deleteProjectFileApi(
  projectId: string,
  filePath: string
): Promise<{ ok: true; deletedPath: string }> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/files`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath }),
  });
  return parseJsonOrThrow<{ ok: true; deletedPath: string }>(res, 'Failed to delete file');
}

export async function createProjectFolderApi(
  projectId: string,
  folderPath: string
): Promise<{ folders: string[] }> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/folders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath }),
  });
  return parseJsonOrThrow<{ folders: string[] }>(res, 'Failed to create folder');
}

export async function renameProjectFolderApi(
  projectId: string,
  oldFolderPath: string,
  newFolderPath: string
): Promise<Project> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/folders/rename`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldFolderPath, newFolderPath }),
    }
  );
  const data = await parseJsonOrThrow<{ project: Project }>(res, 'Failed to rename folder');
  return normalizeServerProject(data.project);
}

export async function deleteProjectFolderApi(
  projectId: string,
  folderPath: string,
  deleteFiles = true
): Promise<Project> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/folders`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath, deleteFiles }),
  });
  const data = await parseJsonOrThrow<{ project: Project }>(res, 'Failed to delete folder');
  return normalizeServerProject(data.project);
}

export async function createProjectVersionApi(
  projectId: string,
  payload: {
    label?: string;
    summary?: string;
    modifiedFiles?: string[];
    files?: Array<{ path: string; content: string; language?: FileLanguage }>;
  }
): Promise<ProjectVersion> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/versions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ version: ProjectVersion }>(
    res,
    'Failed to save version snapshot'
  );
  return {
    ...data.version,
    createdAt: formatIsoDisplayTime(data.version.createdAt),
  };
}

export async function restoreProjectVersionApi(
  projectId: string,
  versionId: string
): Promise<{ project: Project; restoredVersion: ProjectVersion }> {
  const res = await authorizedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(versionId)}/restore`,
    {
      method: 'POST',
    }
  );
  const data = await parseJsonOrThrow<{ project: Project; restoredVersion: ProjectVersion }>(
    res,
    'Failed to restore version'
  );
  return {
    project: normalizeServerProject(data.project),
    restoredVersion: {
      ...data.restoredVersion,
      createdAt: formatIsoDisplayTime(data.restoredVersion.createdAt),
    },
  };
}

export async function updateProjectSettingsApi(
  projectId: string,
  settings: Partial<{
    defaultModelId: AIModelId;
    aiTemperature: number;
    customSystemPrompt: string;
    buildCommand: string;
    outputDirectory: string;
    editorPreferences: Record<string, unknown>;
  }>
): Promise<ProjectSettingsConfig> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  const data = await parseJsonOrThrow<{ settings: ProjectSettingsConfig }>(
    res,
    'Failed to save project settings'
  );
  return data.settings;
}

export async function syncProjectMessagesApi(
  projectId: string,
  messages: ChatMessage[]
): Promise<ChatMessage[]> {
  const res = await authorizedFetch(`/api/projects/${encodeURIComponent(projectId)}/messages`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  const data = await parseJsonOrThrow<{ messages: ChatMessage[] }>(
    res,
    'Failed to sync conversation history'
  );
  return (data.messages ?? []).map((m) => ({
    ...m,
    timestamp: formatIsoDisplayTime(m.timestamp),
  }));
}

export async function importLocalProjectsApi(projects: Project[]): Promise<{
  importedProjects: Project[];
  skippedLocalIds: string[];
  failedProjects: Array<{ localId: string; name: string; error: string }>;
  importedLocalProjects: Record<string, { projectId: string; importedAt: string }>;
}> {
  const payload = projects.map((p) => ({
    localId: p.id,
    name: p.name,
    description: p.description,
    framework: p.framework,
    previewVariant: p.previewVariant,
    branch: p.branch,
    repoName: p.repoName,
    folders: p.folders,
    files: p.files.map((f) => ({
      path: f.path,
      content: f.content,
      language: f.language,
    })),
    versions: p.versions.map((v) => ({
      label: v.label,
      summary: v.summary,
      modifiedFiles: v.modifiedFiles,
      filesSnapshot: v.filesSnapshot.map((sf) => ({
        path: sf.path,
        content: sf.content,
        language: sf.language,
      })),
    })),
    messages: p.messages,
  }));

  const res = await authorizedFetch('/api/projects/import-local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projects: payload }),
  });
  const data = await parseJsonOrThrow<{
    importedProjects: Project[];
    skippedLocalIds: string[];
    failedProjects: Array<{ localId: string; name: string; error: string }>;
    importedLocalProjects: Record<string, { projectId: string; importedAt: string }>;
  }>(res, 'Failed to import local projects');

  return {
    ...data,
    importedProjects: (data.importedProjects ?? []).map(normalizeServerProject),
  };
}
