import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AI_MODELS,
  DEFAULT_USER,
  INITIAL_AUTH_PROVIDERS,
  INITIAL_DB_TABLES,
  INITIAL_DB_USERS,
  INITIAL_DEPLOYMENTS,
  INITIAL_DOMAINS,
  INITIAL_ENV_VARS,
  INITIAL_GITHUB_REPOS,
  INITIAL_PROJECTS,
  INITIAL_STORAGE_BUCKETS,
} from '../data/mockData';
import {
  executeAbortedTurnReconciliation,
  fetchAIProviders,
  isServerUuid,
  reconcileAiTurnMessages,
  resolveWorkspaceModel,
  type ExecuteAbortedTurnReconciliationResult,
} from '../services/aiService';
import { fetchCloudProviders } from '../services/cloudExecutionService';
import {
  applyFileOperations,
  createFileObject,
  detectLanguage,
  formatTimestampNow,
  normalizeFilePath,
  parseFolderAndName,
  renameFileInList,
  validateFileOperations,
} from '../services/fileService';
import { buildNewProject } from '../services/projectService';
import { createVersionSnapshot, restoreVersionSnapshot } from '../services/versionService';
import {
  createProjectApi,
  createProjectFolderApi,
  createProjectVersionApi,
  deleteProjectApi,
  deleteProjectFileApi,
  deleteProjectFolderApi,
  fetchProjectByIdApi,
  fetchProjectsApi,
  fetchUserProfileApi,
  importLocalProjectsApi,
  renameProjectFileApi,
  renameProjectFolderApi,
  restoreProjectVersionApi,
  saveProjectFilesBatchApi,
  syncProjectMessagesApi,
  updateProjectApi,
  updateProjectSettingsApi,
  updateUserProfileApi,
  upsertProjectFileApi,
  WorkspaceApiError,
} from '../services/workspaceApiService';
import {
  fetchDeploymentsApi,
  triggerDeploymentApi,
  syncDeploymentStatusApi,
  fetchEnvVarsApi,
  upsertEnvVarApi,
  updateEnvVarApi,
  deleteEnvVarApi,
  fetchDomainsApi,
  addDomainApi,
  verifyDomainApi,
  deleteDomainApi,
  fetchApiConfigurationsApi,
  upsertApiConfigurationApi,
  updateApiConfigurationApi,
  deleteApiConfigurationApi,
  fetchActivityLogsApi,
  fetchAiHistoryApi,
  fetchVercelStatusApi,
  updateAiMessageStatusApi,
  deleteAiHistoryApi,
} from '../services/platformApiService';
import type {
  ActivityLogItem,
  AIModelId,
  AIModelOption,
  ApiConfigurationItem,
  AuthProviderConfig,
  ChatMessage,
  CloudProviderInfo,
  DatabaseProviderId,
  DatabaseTable,
  DatabaseUserRecord,
  DeploymentRecord,
  DomainRecord,
  EnvVariable,
  FileLanguage,
  GitHubRepo,
  LocalMigrationCandidate,
  PasswordPolicyConfig,
  PendingChangeSet,
  Project,
  ProjectDatabaseInstance,
  ProjectFile,
  ProjectFramework,
  ProjectGitHubLink,
  ProjectSettingsConfig,
  ProjectStatus,
  ProjectVersion,
  StorageBucket,
  UserProfile,
  VercelIntegrationStatus,
  WorkspaceUiPreferences,
} from '../types';

const STORAGE_KEY = 'projectforge_workspace_v2';
const IMPORT_DISMISS_PREFIX = 'pf_local_import_dismissed_';

const DEFAULT_PASSWORD_POLICY: PasswordPolicyConfig = {
  minLength: 8,
  requireUppercase: true,
  requireNumber: true,
  requireSymbol: false,
};

const DEFAULT_PROJECT_SETTINGS: ProjectSettingsConfig = {
  projectId: null,
  defaultModelId: 'gemini-4-hydrogen',
  aiTemperature: 0.3,
  customSystemPrompt: '',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  editorPreferences: {
    editorFont: 'JetBrains Mono',
    tabSize: 2,
    wordWrap: true,
  },
};

function mapPlanTierToBadge(tier?: string): UserProfile['plan'] {
  if (tier === 'PRO') return 'Pro';
  if (tier === 'ENTERPRISE') return 'Team';
  return 'Starter';
}

function buildInitialDatabases(projects: Project[]): ProjectDatabaseInstance[] {
  const platformDb: ProjectDatabaseInstance = {
    id: 'platform_core',
    scope: 'platform',
    name: 'ProjectForge Platform Infrastructure',
    schemaName: 'public',
    provider: 'supabase',
    region: 'ap-northeast-1',
    createdAt: '2026-10-12',
    tables: INITIAL_DB_TABLES,
    migrations: [],
    queryHistory: [],
    activityLog: [
      {
        id: 'act_01',
        actor: 'System',
        action: 'schema.ready',
        target: 'public.projects, public.deployments, audit.workspace_events',
        status: 'Draft',
        timestamp: 'Initial workspace',
      },
    ],
  };

  const firstProj = projects[0];
  const projectDbs: ProjectDatabaseInstance[] = firstProj
    ? [
        {
          id: `projdb_${firstProj.id}`,
          scope: 'project',
          projectId: firstProj.id,
          name: `${firstProj.name} Database`,
          schemaName: `proj_${firstProj.slug.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}`,
          provider: 'supabase',
          region: 'ap-northeast-1',
          createdAt: '2026-12-10',
          tables: [],
          migrations: [],
          queryHistory: [],
          activityLog: [
            {
              id: 'act_p1',
              actor: 'Workspace Owner',
              action: 'database.initialized',
              target: firstProj.name,
              status: 'Draft',
              timestamp: 'Workspace baseline',
            },
          ],
        },
      ]
    : [];

  return [platformDb, ...projectDbs];
}

interface PersistedWorkspaceState {
  isAuthenticated: boolean;
  user: UserProfile;
  projects: Project[];
  activeProjectId: string;
  selectedModel: AIModelId;
  globalSettings: ProjectSettingsConfig;
  githubConnected: boolean;
  githubRepos: GitHubRepo[];
  deployments: DeploymentRecord[];
  envVars: EnvVariable[];
  domains: DomainRecord[];
  apiConfigurations: ApiConfigurationItem[];
  activityLogs: ActivityLogItem[];
  vercelStatus: VercelIntegrationStatus;
  dbTables: DatabaseTable[];
  projectDatabases: ProjectDatabaseInstance[];
  activeDatabaseId: string;
  authProviders: AuthProviderConfig[];
  passwordPolicy: PasswordPolicyConfig;
  dbUsers: DatabaseUserRecord[];
  storageBuckets: StorageBucket[];
}

function hydrateProjects(rawProjects: Project[]): Project[] {
  return rawProjects.map((p) => {
    const hydratedFiles = p.files.map((f) => ({
      ...f,
      savedContent: f.savedContent ?? f.content,
    }));
    const existingVersions =
      Array.isArray(p.versions) && p.versions.length > 0
        ? p.versions
        : [
            createVersionSnapshot({
              label: 'v1.0 Baseline',
              summary: 'Initial workspace snapshot',
              files: hydratedFiles,
              modifiedFiles: hydratedFiles.map((f) => f.path),
            }),
          ];

    return {
      ...p,
      folders: Array.isArray(p.folders) ? p.folders : [],
      files: hydratedFiles,
      versions: existingVersions,
    };
  });
}

function readLocalWorkspaceProjectsRaw(): Project[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
    if (!Array.isArray(parsed.projects)) return [];
    return hydrateProjects(parsed.projects);
  } catch {
    return [];
  }
}

function computeLocalMigrationCandidates(
  importedMap?: Record<string, { projectId: string; importedAt: string }>
): LocalMigrationCandidate[] {
  const localProjects = readLocalWorkspaceProjectsRaw();
  const imported = importedMap ?? {};
  return localProjects.map((p) => ({
    localId: p.id,
    name: p.name,
    description: p.description,
    framework: p.framework,
    fileCount: Array.isArray(p.files) ? p.files.length : 0,
    updatedAt: p.updatedAt,
    previewVariant: p.previewVariant,
    alreadyImported: Boolean(imported[p.id]),
  }));
}

function getInitialSampleState(): PersistedWorkspaceState {
  const localProjects = readLocalWorkspaceProjectsRaw();
  if (typeof window !== 'undefined' && localProjects.length > 0) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
        const validModel = AI_MODELS.some((m) => m.id === parsed.selectedModel)
          ? (parsed.selectedModel as AIModelId)
          : 'gemini-4-hydrogen';
        const defaultDbs = buildInitialDatabases(localProjects);
        return {
          isAuthenticated: false,
          user: parsed.user ?? DEFAULT_USER,
          projects: localProjects,
          activeProjectId: parsed.activeProjectId ?? localProjects[0].id,
          selectedModel: validModel,
          globalSettings: parsed.globalSettings ?? DEFAULT_PROJECT_SETTINGS,
          githubConnected: parsed.githubConnected ?? false,
          githubRepos: parsed.githubRepos ?? INITIAL_GITHUB_REPOS,
          deployments: parsed.deployments ?? INITIAL_DEPLOYMENTS,
          envVars: parsed.envVars ?? INITIAL_ENV_VARS,
          domains: parsed.domains ?? INITIAL_DOMAINS,
          apiConfigurations: parsed.apiConfigurations ?? [],
          activityLogs: parsed.activityLogs ?? [],
          vercelStatus: parsed.vercelStatus ?? { configured: false, source: 'none', projectId: null, teamId: null },
          dbTables: parsed.dbTables ?? INITIAL_DB_TABLES,
          projectDatabases:
            Array.isArray(parsed.projectDatabases) && parsed.projectDatabases.length > 0
              ? parsed.projectDatabases
              : defaultDbs,
          activeDatabaseId: parsed.activeDatabaseId ?? defaultDbs[0].id,
          authProviders: parsed.authProviders ?? INITIAL_AUTH_PROVIDERS,
          passwordPolicy: parsed.passwordPolicy ?? DEFAULT_PASSWORD_POLICY,
          dbUsers: parsed.dbUsers ?? INITIAL_DB_USERS,
          storageBuckets: parsed.storageBuckets ?? INITIAL_STORAGE_BUCKETS,
        };
      }
    } catch {
      // Fall back cleanly to initial sample state
    }
  }

  const initialProjects = hydrateProjects(INITIAL_PROJECTS);
  const initialDbs = buildInitialDatabases(initialProjects);
  return {
    isAuthenticated: false,
    user: DEFAULT_USER,
    projects: initialProjects,
    activeProjectId: initialProjects[0].id,
    selectedModel: 'gemini-4-hydrogen',
    globalSettings: DEFAULT_PROJECT_SETTINGS,
    githubConnected: false,
    githubRepos: INITIAL_GITHUB_REPOS,
    deployments: INITIAL_DEPLOYMENTS,
    envVars: INITIAL_ENV_VARS,
    domains: INITIAL_DOMAINS,
    apiConfigurations: [],
    activityLogs: [],
    vercelStatus: { configured: false, source: 'none', projectId: null, teamId: null },
    dbTables: INITIAL_DB_TABLES,
    projectDatabases: initialDbs,
    activeDatabaseId: initialDbs[0].id,
    authProviders: INITIAL_AUTH_PROVIDERS,
    passwordPolicy: DEFAULT_PASSWORD_POLICY,
    dbUsers: INITIAL_DB_USERS,
    storageBuckets: INITIAL_STORAGE_BUCKETS,
  };
}

function getEmptyAuthenticatedState(): PersistedWorkspaceState {
  return {
    isAuthenticated: true,
    user: {
      id: '',
      name: '',
      email: '',
      role: 'Developer',
      organization: '',
      avatarUrl: DEFAULT_USER.avatarUrl,
      plan: 'Starter',
    },
    projects: [],
    activeProjectId: '',
    selectedModel: 'gemini-4-hydrogen',
    globalSettings: DEFAULT_PROJECT_SETTINGS,
    githubConnected: false,
    githubRepos: [],
    deployments: [],
    envVars: [],
    domains: [],
    apiConfigurations: [],
    activityLogs: [],
    vercelStatus: { configured: false, source: 'none', projectId: null, teamId: null },
    dbTables: [],
    projectDatabases: [],
    activeDatabaseId: '',
    authProviders: INITIAL_AUTH_PROVIDERS,
    passwordPolicy: DEFAULT_PASSWORD_POLICY,
    dbUsers: [],
    storageBuckets: [],
  };
}

export interface PendingApplyRollbackSnapshot {
  projectId: string;
  messageId: string;
  optimisticSnapshotId: string;
  previousStatus: ProjectStatus;
  previousUpdatedAt: string;
  previousFiles: ProjectFile[];
  previousFolders: string[];
  previousFileCount: number | undefined;
  previousVersions: ProjectVersion[];
  previousVersionCount: number | undefined;
  previousMessageChangedFiles: string[] | undefined;
  previousMessagePendingChanges: PendingChangeSet | undefined;
  previousMessageStatus: string | undefined;
}

export function capturePendingApplyRollbackSnapshot(
  project: Project,
  messageId: string,
  optimisticSnapshotId: string
): PendingApplyRollbackSnapshot {
  const targetMsg = project.messages.find((m) => m.id === messageId);
  return {
    projectId: project.id,
    messageId,
    optimisticSnapshotId,
    previousStatus: project.status,
    previousUpdatedAt: project.updatedAt,
    previousFiles: project.files.map((f) => ({ ...f })),
    previousFolders: [...project.folders],
    previousFileCount: project.fileCount,
    previousVersions: project.versions.map((v) => ({
      ...v,
      modifiedFiles: [...v.modifiedFiles],
      filesSnapshot: v.filesSnapshot.map((sf) => ({ ...sf })),
    })),
    previousVersionCount: project.versionCount,
    previousMessageChangedFiles: targetMsg?.changedFiles ? [...targetMsg.changedFiles] : undefined,
    previousMessagePendingChanges: targetMsg?.pendingChanges
      ? {
          ...targetMsg.pendingChanges,
          operations: targetMsg.pendingChanges.operations.map((op) => ({ ...op })),
        }
      : undefined,
    previousMessageStatus: targetMsg?.status,
  };
}

export function rollbackOptimisticPendingApply(
  project: Project,
  snapshot: PendingApplyRollbackSnapshot,
  options?: { keepPersistedFilesAndVersions?: boolean }
): Project {
  const restoredMessages = project.messages.map((m) => {
    if (m.id !== snapshot.messageId) return m;
    return {
      ...m,
      changedFiles: snapshot.previousMessageChangedFiles,
      pendingChanges: snapshot.previousMessagePendingChanges
        ? {
            ...snapshot.previousMessagePendingChanges,
            operations: snapshot.previousMessagePendingChanges.operations.map((op) => ({ ...op })),
          }
        : undefined,
      status: snapshot.previousMessageStatus,
    };
  });

  if (options?.keepPersistedFilesAndVersions) {
    return {
      ...project,
      messages: restoredMessages,
    };
  }

  return {
    ...project,
    status: snapshot.previousStatus,
    updatedAt: snapshot.previousUpdatedAt,
    files: snapshot.previousFiles.map((f) => ({ ...f })),
    folders: [...snapshot.previousFolders],
    fileCount: snapshot.previousFileCount ?? snapshot.previousFiles.length,
    versions: snapshot.previousVersions.map((v) => ({
      ...v,
      modifiedFiles: [...v.modifiedFiles],
      filesSnapshot: v.filesSnapshot.map((sf) => ({ ...sf })),
    })),
    versionCount: snapshot.previousVersionCount ?? snapshot.previousVersions.length,
    messages: restoredMessages,
  };
}

export interface ExecuteApplyPendingChangesParams {
  projectId: string;
  messageId: string;
  pendingChangesOverride?: PendingChangeSet;
  isAuthenticated: boolean;
  inFlightKeys: Set<string>;
  getProject: (projectId: string) => Project | undefined;
  updateProject: (projectId: string, updater: (project: Project) => Project) => void;
  setSaving: (saving: boolean) => void;
  setError: (error: string | null) => void;
  persistBatch?: typeof saveProjectFilesBatchApi;
  persistMessageStatus?: typeof updateAiMessageStatusApi;
  persistSyncMessages?: typeof syncProjectMessagesApi;
}

export async function executeApplyPendingChangesFlow(
  params: ExecuteApplyPendingChangesParams
): Promise<{ ok: boolean; changedPaths?: string[]; error?: string }> {
  const {
    projectId,
    messageId,
    pendingChangesOverride,
    isAuthenticated,
    inFlightKeys,
    getProject,
    updateProject,
    setSaving,
    setError,
  } = params;
  const persistBatch = params.persistBatch ?? saveProjectFilesBatchApi;
  const persistMessageStatus = params.persistMessageStatus ?? updateAiMessageStatusApi;
  const persistSyncMessages = params.persistSyncMessages ?? syncProjectMessagesApi;

  const targetProj = getProject(projectId);
  const targetMsg = targetProj?.messages.find((m) => m.id === messageId);
  const effectiveChanges = pendingChangesOverride ?? targetMsg?.pendingChanges;

  if (!targetProj || !effectiveChanges || effectiveChanges.status === 'applied') {
    return { ok: false, error: 'No pending changes available to apply.' };
  }

  const applyKey = `${projectId}:${messageId}`;
  if (inFlightKeys.has(applyKey)) {
    return { ok: false, error: 'Changes for this message are already being applied.' };
  }

  const { validOperations, rejectedPaths } = validateFileOperations(effectiveChanges.operations);
  if (validOperations.length === 0) {
    const errorMsg =
      rejectedPaths.length > 0
        ? `Blocked unsafe file paths: ${rejectedPaths.join(', ')}`
        : 'No valid file operations found to apply.';
    setError(errorMsg);
    return { ok: false, error: errorMsg };
  }

  const validatedChangeSet: PendingChangeSet = {
    ...effectiveChanges,
    operations: validOperations,
  };

  const { files, folders, changedPaths } = applyFileOperations(
    targetProj.files,
    targetProj.folders,
    validOperations
  );
  const deletedPaths = validOperations
    .filter((op) => op.action === 'delete')
    .map((op) => normalizeFilePath(op.path))
    .filter(Boolean);
  const upsertedPaths = new Set(
    validOperations
      .filter((op) => op.action === 'upsert')
      .map((op) => normalizeFilePath(op.path))
  );

  const snapshotLabel = `v1.${targetProj.versions.length} AI ${validatedChangeSet.mode === 'create' ? 'Scaffold' : 'Edit'}`;
  const snapshotSummary = validatedChangeSet.summary;
  const updatedMessages = targetProj.messages.map((m) =>
    m.id === messageId
      ? {
          ...m,
          changedFiles: changedPaths,
          pendingChanges: { ...validatedChangeSet, status: 'applied' as const },
        }
      : m
  );

  const snapshot = createVersionSnapshot({
    label: snapshotLabel,
    summary: snapshotSummary,
    files,
    modifiedFiles: changedPaths,
  });

  // Capture complete pre-mutation rollback snapshot before any optimistic state change
  const rollbackSnapshot = capturePendingApplyRollbackSnapshot(
    targetProj,
    messageId,
    snapshot.id
  );

  inFlightKeys.add(applyKey);
  let rolledBack = false;
  let savedProjectAfterBatch: Project | null = null;

  updateProject(projectId, (p) => ({
    ...p,
    status: 'Ready',
    updatedAt: 'Just now',
    files,
    folders,
    fileCount: files.length,
    versions: [snapshot, ...p.versions],
    versionCount: p.versions.length + 1,
    messages: p.messages.map((m) =>
      m.id === messageId
        ? {
            ...m,
            changedFiles: changedPaths,
            pendingChanges: { ...validatedChangeSet, status: 'applied' as const },
          }
        : m
    ),
  }));

  if (!isAuthenticated) {
    inFlightKeys.delete(applyKey);
    return { ok: true, changedPaths };
  }

  setSaving(true);
  setError(null);
  try {
    // Persist workspace files, folders, and version snapshot first so a batch-save failure
    // never leaves the database AI message falsely marked 'applied'.
    const { project: savedProject } = await persistBatch(projectId, {
      files: files
        .filter((f) => upsertedPaths.has(f.path))
        .map((f) => ({ path: f.path, content: f.content, language: f.language })),
      deletedPaths,
      folders,
      createVersionSnapshot: true,
      snapshotLabel,
      snapshotSummary,
      status: 'Ready',
    });
    savedProjectAfterBatch = savedProject;

    if (isServerUuid(messageId)) {
      await persistMessageStatus(projectId, messageId, 'applied', changedPaths);
    } else {
      await persistSyncMessages(projectId, updatedMessages);
    }

    updateProject(projectId, () => {
      const mergedMessages = savedProject.messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              changedFiles: changedPaths,
              pendingChanges: {
                ...(m.pendingChanges ?? validatedChangeSet),
                status: 'applied' as const,
              },
            }
          : m
      );
      return {
        ...savedProject,
        messages: mergedMessages,
      };
    });

    return { ok: true, changedPaths };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to persist applied AI changes.';

    if (!rolledBack) {
      rolledBack = true;
      if (savedProjectAfterBatch) {
        // Files and version snapshot were already committed on the server; reflect server files
        // while reverting the AI message status so the UI never falsely displays 'Applied'.
        const committedProject = savedProjectAfterBatch;
        updateProject(projectId, () =>
          rollbackOptimisticPendingApply(committedProject, rollbackSnapshot, {
            keepPersistedFilesAndVersions: true,
          })
        );
      } else {
        updateProject(projectId, (p) => rollbackOptimisticPendingApply(p, rollbackSnapshot));
      }
    }

    setError(message);
    return { ok: false, error: message };
  } finally {
    inFlightKeys.delete(applyKey);
    setSaving(false);
  }
}

export function useProjectStore(isAuthenticated = false, authenticatedUserId?: string) {
  const [state, setState] = useState<PersistedWorkspaceState>(() =>
    isAuthenticated ? getEmptyAuthenticatedState() : getInitialSampleState()
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  const [projectsLoading, setProjectsLoading] = useState(isAuthenticated);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [activeProjectLoading, setActiveProjectLoading] = useState(false);
  const [activeProjectError, setActiveProjectError] = useState<string | null>(null);
  const [activeProjectErrorCode, setActiveProjectErrorCode] = useState<string | null>(null);
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [localImportCandidates, setLocalImportCandidates] = useState<LocalMigrationCandidate[]>([]);
  const [isImportingLocal, setIsImportingLocal] = useState(false);
  const [importLocalResult, setImportLocalResult] = useState<{
    importedCount: number;
    skippedCount: number;
    error?: string;
  } | null>(null);
  const [localImportDismissed, setLocalImportDismissed] = useState(false);
  const openProjectReqIdRef = useRef(0);
  const explicitModelByProjectRef = useRef<Map<string, AIModelId>>(new Map());

  const [aiModels, setAiModels] = useState<AIModelOption[]>(AI_MODELS);
  const aiModelsRef = useRef<AIModelOption[]>(AI_MODELS);
  aiModelsRef.current = aiModels;
  const [cloudProviders, setCloudProviders] = useState<CloudProviderInfo[]>([
    {
      id: 'e2b',
      name: 'E2B Cloud Sandbox',
      description: 'Optional integration · Isolated microVM containers with Node.js & Vite',
      envVarName: 'E2B_API_KEY',
      configured: false,
      optional: true,
    },
    {
      id: 'daytona',
      name: 'Daytona Workspace',
      description: 'Optional integration · Managed cloud development containers via Daytona API',
      envVarName: 'DAYTONA_API_KEY',
      configured: false,
      optional: true,
    },
  ]);

  const messageSyncTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const aiTurnEpochRef = useRef<Record<string, number>>({});
  const abortReconcileControllersRef = useRef<Record<string, AbortController>>({});
  const pendingAbortReconcileRef = useRef<
    Record<
      string,
      {
        tempUserId: string;
        tempAssistantId: string;
        promise: Promise<ExecuteAbortedTurnReconciliationResult>;
      }
    >
  >({});
  const inFlightApplyKeysRef = useRef<Set<string>>(new Set());

  const cancelAbortedTurnReconciliation = useCallback((projectId?: string) => {
    if (projectId) {
      aiTurnEpochRef.current[projectId] = (aiTurnEpochRef.current[projectId] ?? 0) + 1;
      const existing = abortReconcileControllersRef.current[projectId];
      if (existing) {
        existing.abort();
        delete abortReconcileControllersRef.current[projectId];
      }
      delete pendingAbortReconcileRef.current[projectId];
      return;
    }

    Object.keys(abortReconcileControllersRef.current).forEach((pid) => {
      aiTurnEpochRef.current[pid] = (aiTurnEpochRef.current[pid] ?? 0) + 1;
      abortReconcileControllersRef.current[pid]?.abort();
    });
    abortReconcileControllersRef.current = {};
    pendingAbortReconcileRef.current = {};
  }, []);

  const loadAuthenticatedWorkspace = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const [
        profileResult,
        projectsResult,
        deployments,
        envVars,
        domains,
        vercelStatus,
        apiConfigurations,
        activityLogs,
      ] = await Promise.all([
        fetchUserProfileApi()
          .then((data) => ({ ok: true as const, data }))
          .catch((err) => ({ ok: false as const, error: err })),
        fetchProjectsApi({ summary: true })
          .then((data) => ({ ok: true as const, data }))
          .catch((err) => ({ ok: false as const, error: err })),
        fetchDeploymentsApi().catch(() => []),
        fetchEnvVarsApi().catch(() => []),
        fetchDomainsApi().catch(() => []),
        fetchVercelStatusApi().catch(() => ({
          configured: false,
          source: 'none' as const,
          projectId: null,
          teamId: null,
        })),
        fetchApiConfigurationsApi().catch(() => []),
        fetchActivityLogsApi().catch(() => []),
      ]);

      if (!projectsResult.ok) {
        const message =
          projectsResult.error instanceof Error
            ? projectsResult.error.message
            : 'Unable to load your Supabase projects.';
        setProjectsError(message);
      }

      const loadedProjects = projectsResult.ok ? projectsResult.data : [];

      let nextUser: UserProfile | null = null;
      let nextGlobalSettings: ProjectSettingsConfig | null = null;
      if (profileResult.ok) {
        const profileRes = profileResult.data;
        nextUser = {
          id: profileRes.profile.id,
          name: profileRes.profile.displayName,
          email: profileRes.profile.email,
          role: profileRes.profile.roleTitle,
          organization: profileRes.profile.organization,
          avatarUrl: profileRes.profile.avatarUrl || DEFAULT_USER.avatarUrl,
          plan: mapPlanTierToBadge(profileRes.profile.planTier),
          uiPreferences: profileRes.profile.uiPreferences,
          importedLocalProjects: profileRes.profile.importedLocalProjects,
        };
        nextGlobalSettings = profileRes.preferences ?? DEFAULT_PROJECT_SETTINGS;
        const candidates = computeLocalMigrationCandidates(
          profileRes.profile.importedLocalProjects
        );
        setLocalImportCandidates(candidates);
      } else {
        setLocalImportCandidates(computeLocalMigrationCandidates(undefined));
      }

      if (typeof window !== 'undefined' && authenticatedUserId) {
        setLocalImportDismissed(
          window.localStorage.getItem(`${IMPORT_DISMISS_PREFIX}${authenticatedUserId}`) === '1'
        );
      }

      setState((prev) => {
        // Preserve already-hydrated full files/versions/messages for the active project if unchanged
        const prevById = new Map(prev.projects.map((p) => [p.id, p]));
        const mergedProjects = loadedProjects.map((summaryProj) => {
          const existing = prevById.get(summaryProj.id);
          if (
            existing &&
            existing.hydrated &&
            existing.updatedAtIso &&
            existing.updatedAtIso === summaryProj.updatedAtIso
          ) {
            return {
              ...summaryProj,
              files: existing.files,
              versions: existing.versions,
              messages: existing.messages,
              hydrated: true,
            };
          }
          return summaryProj;
        });

        const defaultDbs = buildInitialDatabases(mergedProjects);
        const stillValidActive = mergedProjects.some((p) => p.id === prev.activeProjectId);
        const nextActiveProjectId = stillValidActive
          ? prev.activeProjectId
          : (mergedProjects[0]?.id ?? '');
        const activeProj = mergedProjects.find((p) => p.id === nextActiveProjectId);
        const explicitChoice = nextActiveProjectId
          ? explicitModelByProjectRef.current.get(nextActiveProjectId)
          : undefined;
        const nextSelectedModel = explicitChoice
          ? resolveWorkspaceModel(explicitChoice, aiModelsRef.current, {
              preserveExplicitUnconfigured: true,
            }).modelId
          : resolveWorkspaceModel(
              activeProj?.settings?.defaultModelId ??
                nextGlobalSettings?.defaultModelId ??
                prev.selectedModel,
              aiModelsRef.current,
              { preserveExplicitUnconfigured: false }
            ).modelId;
        return {
          ...prev,
          isAuthenticated: true,
          user: nextUser ?? prev.user,
          projects: projectsResult.ok ? mergedProjects : prev.projects,
          activeProjectId: nextActiveProjectId,
          selectedModel: nextSelectedModel,
          globalSettings: nextGlobalSettings ?? prev.globalSettings,
          deployments,
          envVars,
          domains,
          vercelStatus,
          apiConfigurations,
          activityLogs,
          projectDatabases: defaultDbs,
          activeDatabaseId: defaultDbs[0]?.id ?? prev.activeDatabaseId,
        };
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load your Supabase workspace.';
      setProjectsError(message);
      setState((prev) => ({
        ...prev,
        isAuthenticated: true,
        projects: [],
        activeProjectId: '',
      }));
    } finally {
      setProjectsLoading(false);
    }
  }, [authenticatedUserId]);

  useEffect(() => {
    if (!isAuthenticated) {
      // Signed-out workspace remains isolated on local sample storage
      const sample = getInitialSampleState();
      setState(sample);
      setProjectsLoading(false);
      setProjectsError(null);
      setActiveProjectLoading(false);
      setActiveProjectError(null);
      setActiveProjectErrorCode(null);
      setWorkspaceError(null);
      setLocalImportCandidates([]);
      setImportLocalResult(null);
      return;
    }

    // Clear sample projects before loading authenticated Supabase records
    setState((prev) => ({
      ...getEmptyAuthenticatedState(),
      user: prev.isAuthenticated ? prev.user : getEmptyAuthenticatedState().user,
    }));
    setActiveProjectError(null);
    setActiveProjectErrorCode(null);
    void loadAuthenticatedWorkspace();
  }, [isAuthenticated, authenticatedUserId, loadAuthenticatedWorkspace]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    fetchAIProviders().then((models) => {
      if (!active) return;
      aiModelsRef.current = models;
      setAiModels(models);
      setState((prev) => {
        const hasExplicitChoice = Boolean(
          prev.activeProjectId && explicitModelByProjectRef.current.has(prev.activeProjectId)
        );
        const activeProj = prev.projects.find((p) => p.id === prev.activeProjectId);
        const preferred = hasExplicitChoice
          ? explicitModelByProjectRef.current.get(prev.activeProjectId)
          : (activeProj?.settings?.defaultModelId ?? prev.selectedModel);
        const resolved = resolveWorkspaceModel(preferred, models, {
          preserveExplicitUnconfigured: hasExplicitChoice,
        });
        if (resolved.modelId !== prev.selectedModel) {
          return { ...prev, selectedModel: resolved.modelId };
        }
        return prev;
      });
    });
    fetchCloudProviders().then((providers) => {
      if (active && providers.length > 0) setCloudProviders(providers);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Persist local sample state ONLY when signed out (never mix authenticated DB data into localStorage sample key)
  useEffect(() => {
    if (isAuthenticated || state.isAuthenticated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
  }, [isAuthenticated, state]);

  const scheduleMessageSync = useCallback(
    (projectId: string, messages: ChatMessage[]) => {
      if (!isAuthenticated || !projectId) return;
      if (messageSyncTimersRef.current[projectId]) {
        clearTimeout(messageSyncTimersRef.current[projectId]);
      }
      messageSyncTimersRef.current[projectId] = setTimeout(() => {
        delete messageSyncTimersRef.current[projectId];
        void syncProjectMessagesApi(projectId, messages).catch(() => {
          // Silent background sync retry happens on next message or save
        });
      }, 350);
    },
    [isAuthenticated]
  );

  const signIn = useCallback((name?: string, email?: string, userId?: string) => {
    setState((prev) => ({
      ...prev,
      isAuthenticated: true,
      user: {
        ...prev.user,
        id: userId?.trim() || prev.user.id,
        name: name?.trim() || prev.user.name,
        email: email?.trim() || prev.user.email,
      },
    }));
  }, []);

  const signOut = useCallback(() => {
    Object.values(messageSyncTimersRef.current).forEach(clearTimeout);
    messageSyncTimersRef.current = {};
    cancelAbortedTurnReconciliation();
    explicitModelByProjectRef.current.clear();
    const sample = getInitialSampleState();
    setState({ ...sample, isAuthenticated: false });
  }, [cancelAbortedTurnReconciliation]);

  const updateUser = useCallback(
    async (patch: Partial<UserProfile>): Promise<{ ok: boolean; error?: string }> => {
      setState((prev) => ({
        ...prev,
        user: { ...prev.user, ...patch },
      }));

      if (!isAuthenticated) return { ok: true };

      const hasServerProfileField =
        patch.name !== undefined ||
        patch.role !== undefined ||
        patch.organization !== undefined ||
        patch.avatarUrl !== undefined ||
        patch.uiPreferences !== undefined;

      if (!hasServerProfileField) return { ok: true };

      setProfileSaving(true);
      setWorkspaceError(null);
      try {
        const res = await updateUserProfileApi({
          displayName: patch.name,
          roleTitle: patch.role,
          organization: patch.organization,
          avatarUrl: patch.avatarUrl,
          uiPreferences: patch.uiPreferences,
        });
        setState((prev) => ({
          ...prev,
          user: {
            ...prev.user,
            name: res.profile.displayName,
            role: res.profile.roleTitle,
            organization: res.profile.organization,
            avatarUrl: res.profile.avatarUrl || prev.user.avatarUrl,
            uiPreferences: res.profile.uiPreferences,
            importedLocalProjects: res.profile.importedLocalProjects,
          },
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update profile.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setProfileSaving(false);
      }
    },
    [isAuthenticated]
  );

  const saveProfileAndPreferences = useCallback(
    async (input: {
      displayName?: string;
      roleTitle?: string;
      organization?: string;
      uiPreferences?: WorkspaceUiPreferences;
      preferences?: Partial<ProjectSettingsConfig>;
    }): Promise<{ ok: boolean; error?: string }> => {
      setState((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          ...(input.displayName !== undefined ? { name: input.displayName } : {}),
          ...(input.roleTitle !== undefined ? { role: input.roleTitle } : {}),
          ...(input.organization !== undefined ? { organization: input.organization } : {}),
          ...(input.uiPreferences
            ? { uiPreferences: { ...(prev.user.uiPreferences ?? {}), ...input.uiPreferences } }
            : {}),
        },
        ...(input.preferences
          ? {
              selectedModel: input.preferences.defaultModelId ?? prev.selectedModel,
              globalSettings: {
                ...prev.globalSettings,
                ...input.preferences,
              },
            }
          : {}),
      }));

      if (!isAuthenticated) return { ok: true };

      setProfileSaving(true);
      setWorkspaceError(null);
      try {
        const res = await updateUserProfileApi(input);
        setState((prev) => ({
          ...prev,
          selectedModel: res.preferences?.defaultModelId ?? prev.selectedModel,
          globalSettings: res.preferences ?? prev.globalSettings,
          user: {
            ...prev.user,
            name: res.profile.displayName,
            role: res.profile.roleTitle,
            organization: res.profile.organization,
            uiPreferences: res.profile.uiPreferences,
            importedLocalProjects: res.profile.importedLocalProjects,
          },
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save preferences.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setProfileSaving(false);
      }
    },
    [isAuthenticated]
  );

  const setActiveProject = useCallback(
    (projectId: string) => {
      const previousActiveId = stateRef.current.activeProjectId;
      if (previousActiveId && previousActiveId !== projectId) {
        cancelAbortedTurnReconciliation(previousActiveId);
      }
      setState((prev) => {
        const targetProj = prev.projects.find((p) => p.id === projectId);
        const explicitChoice = explicitModelByProjectRef.current.get(projectId);
        const resolvedModel = explicitChoice
          ? resolveWorkspaceModel(explicitChoice, aiModelsRef.current, {
              preserveExplicitUnconfigured: true,
            }).modelId
          : resolveWorkspaceModel(
              targetProj?.settings?.defaultModelId ?? prev.globalSettings.defaultModelId,
              aiModelsRef.current,
              { preserveExplicitUnconfigured: false }
            ).modelId;
        return {
          ...prev,
          activeProjectId: projectId,
          selectedModel: resolvedModel,
        };
      });
    },
    [cancelAbortedTurnReconciliation]
  );

  const clearWorkspaceError = useCallback(() => {
    setWorkspaceError(null);
  }, []);

  const openProject = useCallback(
    async (
      projectId: string
    ): Promise<{ ok: boolean; project?: Project; error?: string; code?: string }> => {
      const cleanId = projectId.trim();
      if (!cleanId) {
        const message = 'No project ID specified.';
        setActiveProjectError(message);
        setActiveProjectErrorCode('PROJECT_NOT_FOUND');
        setActiveProjectLoading(false);
        return { ok: false, error: message, code: 'PROJECT_NOT_FOUND' };
      }

      if (!isAuthenticated) {
        const found = stateRef.current.projects.find((p) => p.id === cleanId);
        if (!found) {
          const message = 'Project not found in local workspace.';
          setActiveProjectError(message);
          setActiveProjectErrorCode('PROJECT_NOT_FOUND');
          return { ok: false, error: message, code: 'PROJECT_NOT_FOUND' };
        }
        setActiveProjectError(null);
        setActiveProjectErrorCode(null);
        setState((prev) => {
          const explicitChoice = explicitModelByProjectRef.current.get(found.id);
          const resolvedModel = explicitChoice
            ? resolveWorkspaceModel(explicitChoice, aiModelsRef.current, {
                preserveExplicitUnconfigured: true,
              }).modelId
            : resolveWorkspaceModel(
                found.settings?.defaultModelId ?? prev.globalSettings.defaultModelId,
                aiModelsRef.current,
                { preserveExplicitUnconfigured: false }
              ).modelId;
          return { ...prev, activeProjectId: found.id, selectedModel: resolvedModel };
        });
        return { ok: true, project: found };
      }

      const previousActiveId = stateRef.current.activeProjectId;
      if (previousActiveId && previousActiveId !== cleanId) {
        cancelAbortedTurnReconciliation(previousActiveId);
      }

      const reqId = ++openProjectReqIdRef.current;
      setActiveProjectLoading(true);
      setActiveProjectError(null);
      setActiveProjectErrorCode(null);
      setState((prev) => ({ ...prev, activeProjectId: cleanId }));

      try {
        const freshProject = await fetchProjectByIdApi(cleanId);
        if (openProjectReqIdRef.current !== reqId) {
          return { ok: true, project: freshProject };
        }
        setState((prev) => {
          const exists = prev.projects.some((p) => p.id === freshProject.id);
          const nextProjects = exists
            ? prev.projects.map((p) => (p.id === freshProject.id ? freshProject : p))
            : [freshProject, ...prev.projects];
          const explicitChoice = explicitModelByProjectRef.current.get(freshProject.id);
          const resolvedModel = explicitChoice
            ? resolveWorkspaceModel(explicitChoice, aiModelsRef.current, {
                preserveExplicitUnconfigured: true,
              }).modelId
            : resolveWorkspaceModel(
                freshProject.settings?.defaultModelId ?? prev.globalSettings.defaultModelId,
                aiModelsRef.current,
                { preserveExplicitUnconfigured: false }
              ).modelId;
          return {
            ...prev,
            projects: nextProjects,
            activeProjectId: freshProject.id,
            selectedModel: resolvedModel,
          };
        });
        return { ok: true, project: freshProject };
      } catch (err) {
        const code = err instanceof WorkspaceApiError ? err.code : 'PROJECT_LOAD_ERROR';
        const message =
          err instanceof Error ? err.message : 'Unable to load this project from Supabase.';
        if (openProjectReqIdRef.current === reqId) {
          setActiveProjectError(message);
          setActiveProjectErrorCode(code);
        }
        return { ok: false, error: message, code };
      } finally {
        if (openProjectReqIdRef.current === reqId) {
          setActiveProjectLoading(false);
        }
      }
    },
    [isAuthenticated, cancelAbortedTurnReconciliation]
  );

  const setSelectedModel = useCallback(
    (modelId: AIModelId) => {
      const activeId = stateRef.current.activeProjectId;
      if (activeId) {
        explicitModelByProjectRef.current.set(activeId, modelId);
      }
      setState((prev) => ({
        ...prev,
        selectedModel: modelId,
        projects: activeId
          ? prev.projects.map((p) =>
              p.id === activeId
                ? {
                    ...p,
                    settings: {
                      ...(p.settings ?? { ...DEFAULT_PROJECT_SETTINGS, projectId: activeId }),
                      defaultModelId: modelId,
                    },
                  }
                : p
            )
          : prev.projects,
      }));
      if (isAuthenticated && activeId) {
        void updateProjectSettingsApi(activeId, { defaultModelId: modelId }).catch((err) => {
          setWorkspaceError(
            err instanceof Error
              ? `Model switched locally, but failed to save default model: ${err.message}`
              : 'Model switched locally, but failed to save project default model.'
          );
        });
      }
    },
    [isAuthenticated]
  );

  const createProject = useCallback(
    async (input: {
      name: string;
      description: string;
      framework: ProjectFramework;
      previewVariant?: Project['previewVariant'];
      initialPrompt?: string;
      folders?: string[];
      files?: Array<{ path: string; content: string; language?: FileLanguage }>;
    }): Promise<{ project?: Project; error?: string; code?: string }> => {
      if (!isAuthenticated) {
        const newProject = buildNewProject(input);
        if (input.files && input.files.length > 0) {
          newProject.files = input.files.map((f) => createFileObject(f.path, f.content, false));
          newProject.folders =
            input.folders && input.folders.length > 0
              ? input.folders
              : Array.from(new Set(newProject.files.map((f) => f.folder).filter((fl) => fl !== 'root')));
        }
        if (input.initialPrompt?.trim()) {
          newProject.messages = [
            ...newProject.messages,
            {
              id: `msg_u_${Date.now()}`,
              role: 'user',
              content: input.initialPrompt.trim(),
              timestamp: 'Just now',
            },
          ];
        }
        newProject.hydrated = true;
        newProject.fileCount = newProject.files.length;
        newProject.versionCount = newProject.versions.length;
        newProject.messageCount = newProject.messages.length;
        newProject.promptCount = newProject.messages.filter((m) => m.role === 'user').length;
        setState((prev) => ({
          ...prev,
          projects: [newProject, ...prev.projects],
          activeProjectId: newProject.id,
        }));
        return { project: newProject };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const created = await createProjectApi(input);
        setState((prev) => ({
          ...prev,
          projects: [created, ...prev.projects.filter((p) => p.id !== created.id)],
          activeProjectId: created.id,
        }));
        return { project: created };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to create project.';
        const code = err instanceof WorkspaceApiError ? err.code : 'PROJECT_CREATE_ERROR';
        setWorkspaceError(message);
        return { error: message, code };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const updateProjectDetails = useCallback(
    async (
      projectId: string,
      patch: Partial<{
        name: string;
        description: string;
        framework: ProjectFramework;
        status: ProjectStatus;
        branch: string;
        repoName: string | null;
      }>
    ): Promise<{ ok: boolean; project?: Project; error?: string }> => {
      if (!isAuthenticated) {
        let updatedProj: Project | undefined;
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => {
            if (p.id !== projectId) return p;
            updatedProj = {
              ...p,
              ...patch,
              repoName: patch.repoName === null ? '' : (patch.repoName ?? p.repoName),
              updatedAt: 'Just now',
            };
            return updatedProj;
          }),
        }));
        return { ok: true, project: updatedProj };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const updated = await updateProjectApi(projectId, patch);
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => (p.id === projectId ? updated : p)),
        }));
        return { ok: true, project: updated };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update project.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const deleteProject = useCallback(
    async (projectId: string): Promise<{ ok: boolean; error?: string }> => {
      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        try {
          await deleteProjectApi(projectId);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to delete project.';
          setWorkspaceError(message);
          setWorkspaceSaving(false);
          return { ok: false, error: message };
        }
        setWorkspaceSaving(false);
      }

      setState((prev) => {
        const remaining = prev.projects.filter((p) => p.id !== projectId);
        return {
          ...prev,
          projects: remaining,
          activeProjectId:
            prev.activeProjectId === projectId ? (remaining[0]?.id ?? '') : prev.activeProjectId,
        };
      });
      return { ok: true };
    },
    [isAuthenticated]
  );

  const createFile = useCallback(
    (projectId: string, rawPath: string, content = '') => {
      const clean = normalizeFilePath(rawPath);
      if (!clean) return null;
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj || targetProj.files.some((f) => f.path === clean)) {
        return clean;
      }
      const prevFiles = targetProj.files;
      const prevFolders = targetProj.folders;
      const prevFileCount = targetProj.fileCount;
      const newFile = createFileObject(clean, content, !isAuthenticated);

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          if (p.files.some((f) => f.path === newFile.path)) return p;
          const nextFolders =
            newFile.folder !== 'root' && !p.folders.includes(newFile.folder)
              ? [...p.folders, newFile.folder]
              : p.folders;
          const nextFiles = [...p.files, newFile];
          return {
            ...p,
            updatedAt: 'Just now',
            folders: nextFolders,
            files: nextFiles,
            fileCount: nextFiles.length,
          };
        }),
      }));

      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        void upsertProjectFileApi(projectId, {
          path: clean,
          content,
          language: detectLanguage(clean),
        })
          .then(({ file, folders }) => {
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      folders,
                      files: p.files.map((f) => (f.path === clean ? file : f)),
                      fileCount: p.files.length,
                    }
                  : p
              ),
            }));
          })
          .catch((err) => {
            setWorkspaceError(err instanceof Error ? err.message : 'Failed to create file.');
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      files: prevFiles,
                      folders: prevFolders,
                      fileCount: prevFileCount ?? prevFiles.length,
                    }
                  : p
              ),
            }));
          })
          .finally(() => setWorkspaceSaving(false));
      }

      return newFile.path;
    },
    [isAuthenticated]
  );

  const createFolder = useCallback(
    (projectId: string, rawFolderPath: string) => {
      const clean = normalizeFilePath(rawFolderPath);
      if (!clean) return;
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj || targetProj.folders.includes(clean)) return;
      const prevFolders = targetProj.folders;

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          if (p.folders.includes(clean)) return p;
          return {
            ...p,
            updatedAt: 'Just now',
            folders: [...p.folders, clean],
          };
        }),
      }));

      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        void createProjectFolderApi(projectId, clean)
          .then(({ folders }) => {
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) => (p.id === projectId ? { ...p, folders } : p)),
            }));
          })
          .catch((err) => {
            setWorkspaceError(err instanceof Error ? err.message : 'Failed to create folder.');
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId ? { ...p, folders: prevFolders } : p
              ),
            }));
          })
          .finally(() => setWorkspaceSaving(false));
      }
    },
    [isAuthenticated]
  );

  const renameFolder = useCallback(
    async (
      projectId: string,
      oldFolderPath: string,
      newFolderPath: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const cleanOld = normalizeFilePath(oldFolderPath);
      const cleanNew = normalizeFilePath(newFolderPath);
      if (!cleanOld || !cleanNew || cleanOld === cleanNew) {
        return { ok: false, error: 'Provide a valid new folder path.' };
      }

      if (!isAuthenticated) {
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => {
            if (p.id !== projectId) return p;
            const nextFolders = p.folders.map((f) => {
              if (f === cleanOld) return cleanNew;
              if (f.startsWith(`${cleanOld}/`)) return `${cleanNew}${f.slice(cleanOld.length)}`;
              return f;
            });
            if (!nextFolders.includes(cleanNew)) nextFolders.push(cleanNew);
            const nextFiles = p.files.map((f) => {
              if (!f.path.startsWith(`${cleanOld}/`)) return f;
              const nextPath = `${cleanNew}${f.path.slice(cleanOld.length)}`;
              const parsed = parseFolderAndName(nextPath);
              return {
                ...f,
                path: nextPath,
                folder: parsed.folder,
                name: parsed.name,
                updatedAt: formatTimestampNow(),
              };
            });
            return { ...p, updatedAt: 'Just now', folders: nextFolders, files: nextFiles };
          }),
        }));
        return { ok: true };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const updatedProject = await renameProjectFolderApi(projectId, cleanOld, cleanNew);
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => (p.id === projectId ? updatedProject : p)),
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to rename folder.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const deleteFolder = useCallback(
    async (
      projectId: string,
      folderPath: string,
      deleteFiles = true
    ): Promise<{ ok: boolean; error?: string }> => {
      const clean = normalizeFilePath(folderPath);
      if (!clean) return { ok: false, error: 'Invalid folder path.' };

      if (!isAuthenticated) {
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => {
            if (p.id !== projectId) return p;
            return {
              ...p,
              updatedAt: 'Just now',
              folders: p.folders.filter((f) => f !== clean && !f.startsWith(`${clean}/`)),
              files: deleteFiles
                ? p.files.filter((f) => !f.path.startsWith(`${clean}/`))
                : p.files,
            };
          }),
        }));
        return { ok: true };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const updatedProject = await deleteProjectFolderApi(projectId, clean, deleteFiles);
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => (p.id === projectId ? updatedProject : p)),
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to delete folder.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const renameFile = useCallback(
    (projectId: string, oldPath: string, newRawPath: string) => {
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj) return oldPath;
      const prevFiles = targetProj.files;
      const prevFolders = targetProj.folders;
      const { files: optimisticFiles, newPath: resultingPath } = renameFileInList(
        prevFiles,
        oldPath,
        newRawPath
      );

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const renamed = optimisticFiles.find((f) => f.path === resultingPath);
          const nextFolders =
            renamed && renamed.folder !== 'root' && !p.folders.includes(renamed.folder)
              ? [...p.folders, renamed.folder]
              : p.folders;
          return { ...p, updatedAt: 'Just now', folders: nextFolders, files: optimisticFiles };
        }),
      }));

      if (isAuthenticated && resultingPath !== oldPath) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        void renameProjectFileApi(projectId, oldPath, resultingPath)
          .then(({ file, folders }) => {
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      folders,
                      files: p.files.map((f) => (f.path === resultingPath ? file : f)),
                    }
                  : p
              ),
            }));
          })
          .catch((err) => {
            setWorkspaceError(err instanceof Error ? err.message : 'Failed to rename file.');
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? { ...p, files: prevFiles, folders: prevFolders }
                  : p
              ),
            }));
          })
          .finally(() => setWorkspaceSaving(false));
      }

      return resultingPath;
    },
    [isAuthenticated]
  );

  const deleteFile = useCallback(
    (projectId: string, targetPath: string) => {
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj) return;
      const prevFiles = targetProj.files;
      const prevFileCount = targetProj.fileCount;

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const nextFiles = p.files.filter((f) => f.path !== targetPath);
          return {
            ...p,
            updatedAt: 'Just now',
            files: nextFiles,
            fileCount: nextFiles.length,
          };
        }),
      }));

      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        void deleteProjectFileApi(projectId, targetPath)
          .catch((err) => {
            setWorkspaceError(err instanceof Error ? err.message : 'Failed to delete file.');
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      files: prevFiles,
                      fileCount: prevFileCount ?? prevFiles.length,
                    }
                  : p
              ),
            }));
          })
          .finally(() => setWorkspaceSaving(false));
      }
    },
    [isAuthenticated]
  );

  const updateProjectFile = useCallback(
    (projectId: string, filePath: string, nextContent: string, markModified = true) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            updatedAt: 'Just now',
            files: p.files.map((f) =>
              f.path === filePath
                ? {
                    ...f,
                    content: nextContent,
                    modified: markModified ? nextContent !== (f.savedContent ?? '') : false,
                    savedContent: markModified ? f.savedContent : nextContent,
                    updatedAt: formatTimestampNow(),
                  }
                : f
            ),
          };
        }),
      }));
    },
    []
  );

  const saveSingleFile = useCallback(
    (projectId: string, filePath: string) => {
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      const targetFile = targetProj?.files.find((f) => f.path === filePath);
      if (!targetProj || !targetFile) return;
      const prevSavedContent = targetFile.savedContent;
      const prevModified = targetFile.modified;
      const prevUpdatedAt = targetFile.updatedAt;

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                updatedAt: 'Just now',
                files: p.files.map((f) =>
                  f.path === filePath
                    ? {
                        ...f,
                        modified: false,
                        savedContent: f.content,
                        updatedAt: formatTimestampNow(),
                      }
                    : f
                ),
              }
            : p
        ),
      }));

      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        void upsertProjectFileApi(projectId, {
          path: targetFile.path,
          content: targetFile.content,
          language: targetFile.language,
        })
          .then(({ file, folders }) => {
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      folders,
                      files: p.files.map((f) => (f.path === filePath ? file : f)),
                    }
                  : p
              ),
            }));
          })
          .catch((err) => {
            setWorkspaceError(err instanceof Error ? err.message : 'Failed to save file.');
            setState((prev) => ({
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      files: p.files.map((f) =>
                        f.path === filePath
                          ? {
                              ...f,
                              modified: prevModified || f.content !== (prevSavedContent ?? ''),
                              savedContent: prevSavedContent,
                              updatedAt: prevUpdatedAt,
                            }
                          : f
                      ),
                    }
                  : p
              ),
            }));
          })
          .finally(() => setWorkspaceSaving(false));
      }
    },
    [isAuthenticated]
  );

  const markProjectSaved = useCallback(
    async (projectId: string, createSnapshot = true): Promise<{ ok: boolean; error?: string }> => {
      const proj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!proj) return { ok: false, error: 'Project not found.' };
      const modifiedFiles = proj.files.filter((f) => f.modified);

      if (!isAuthenticated) {
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => {
            if (p.id !== projectId) return p;
            const modifiedPaths = p.files.filter((f) => f.modified).map((f) => f.path);
            const savedFiles = p.files.map((f) => ({
              ...f,
              modified: false,
              savedContent: f.content,
            }));
            const nextVersions =
              createSnapshot && modifiedPaths.length > 0
                ? [
                    createVersionSnapshot({
                      label: `v1.${p.versions.length} Manual Save`,
                      summary: `Saved ${modifiedPaths.length} edited file(s)`,
                      files: savedFiles,
                      modifiedFiles: modifiedPaths,
                    }),
                    ...p.versions,
                  ]
                : p.versions;

            return {
              ...p,
              updatedAt: 'Just now',
              files: savedFiles,
              versions: nextVersions,
            };
          }),
        }));
        return { ok: true };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const filesToSave = modifiedFiles.length > 0 ? modifiedFiles : proj.files;
        const { project: savedProject } = await saveProjectFilesBatchApi(projectId, {
          files: filesToSave.map((f) => ({
            path: f.path,
            content: f.content,
            language: f.language,
          })),
          folders: proj.folders,
          createVersionSnapshot: createSnapshot && modifiedFiles.length > 0,
          snapshotLabel: `v1.${proj.versions.length} Manual Save`,
          snapshotSummary: `Saved ${modifiedFiles.length} edited file(s)`,
        });

        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => (p.id === projectId ? savedProject : p)),
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save workspace files.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const appendProjectMessage = useCallback(
    (projectId: string, message: ChatMessage, options?: { syncToServer?: boolean }) => {
      setState((prev) => {
        const nextProjects = prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const nextMessages = [...p.messages, message];
          return {
            ...p,
            updatedAt: 'Just now',
            messages: nextMessages,
            messageCount: nextMessages.length,
            promptCount: nextMessages.filter((m) => m.role === 'user').length,
          };
        });
        if (options?.syncToServer === true) {
          const updatedProj = nextProjects.find((p) => p.id === projectId);
          if (updatedProj) {
            scheduleMessageSync(projectId, updatedProj.messages);
          }
        }
        return { ...prev, projects: nextProjects };
      });
    },
    [scheduleMessageSync]
  );

  const updateProjectMessage = useCallback(
    (projectId: string, messageId: string, updater: (msg: ChatMessage) => ChatMessage) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const updatedMessages = p.messages.map((m) => (m.id === messageId ? updater(m) : m));
          return { ...p, messages: updatedMessages };
        }),
      }));
    },
    []
  );

  const reconcileProjectAiTurn = useCallback(
    (
      projectId: string,
      params: {
        tempUserId?: string;
        tempAssistantId: string;
        serverUserId?: string;
        serverAssistantId?: string;
        assistantPatch: Partial<ChatMessage>;
      }
    ) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const reconciled = reconcileAiTurnMessages(p.messages, params);
          return {
            ...p,
            updatedAt: 'Just now',
            messages: reconciled,
            messageCount: reconciled.length,
            promptCount: reconciled.filter((m) => m.role === 'user').length,
          };
        }),
      }));
    },
    []
  );

  const reconcileAbortedAiTurn = useCallback(
    async (
      projectId: string,
      params: {
        tempUserId: string;
        tempAssistantId: string;
        promptContent: string;
        hadPartialOutput: boolean;
        knownServerIds: string[];
      }
    ): Promise<ExecuteAbortedTurnReconciliationResult> => {
      if (!isAuthenticated || !isServerUuid(projectId)) {
        return { reconciled: false };
      }

      // Cancel any older reconciliation for this project and advance the epoch
      cancelAbortedTurnReconciliation(projectId);
      const epoch = (aiTurnEpochRef.current[projectId] ?? 0) + 1;
      aiTurnEpochRef.current[projectId] = epoch;

      const controller = new AbortController();
      abortReconcileControllersRef.current[projectId] = controller;

      const isStillValid = () =>
        !controller.signal.aborted &&
        aiTurnEpochRef.current[projectId] === epoch &&
        stateRef.current.activeProjectId === projectId;

      const promise = executeAbortedTurnReconciliation({
        projectId,
        tempUserId: params.tempUserId,
        tempAssistantId: params.tempAssistantId,
        promptContent: params.promptContent,
        hadPartialOutput: params.hadPartialOutput,
        knownServerIds: params.knownServerIds,
        signal: controller.signal,
        isStillValid,
        getCurrentMessages: () => {
          const proj = stateRef.current.projects.find((p) => p.id === projectId);
          return proj ? proj.messages : null;
        },
        applyMessages: (reconciledMessages) => {
          if (!isStillValid()) return;
          setState((prev) => {
            if (prev.activeProjectId !== projectId || aiTurnEpochRef.current[projectId] !== epoch) {
              return prev;
            }
            return {
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === projectId
                  ? {
                      ...p,
                      updatedAt: 'Just now',
                      messages: reconciledMessages,
                      messageCount: reconciledMessages.length,
                      promptCount: reconciledMessages.filter((m) => m.role === 'user').length,
                    }
                  : p
              ),
            };
          });
        },
        fetchHistory: (pid, opts) => fetchAiHistoryApi(pid, opts),
      }).finally(() => {
        if (abortReconcileControllersRef.current[projectId] === controller) {
          delete abortReconcileControllersRef.current[projectId];
        }
        if (pendingAbortReconcileRef.current[projectId]?.promise === promise) {
          delete pendingAbortReconcileRef.current[projectId];
        }
      });

      pendingAbortReconcileRef.current[projectId] = {
        tempUserId: params.tempUserId,
        tempAssistantId: params.tempAssistantId,
        promise,
      };

      return promise;
    },
    [isAuthenticated, cancelAbortedTurnReconciliation]
  );

  const removeMessagesFrom = useCallback(
    async (
      projectId: string,
      messageId: string
    ): Promise<{ ok: boolean; deletedCount?: number; error?: string }> => {
      if (messageSyncTimersRef.current[projectId]) {
        clearTimeout(messageSyncTimersRef.current[projectId]);
        delete messageSyncTimersRef.current[projectId];
      }

      let effectiveMessageId = messageId;
      let resolvedServerFromId: string | undefined;

      // If Regenerate is clicked while an aborted-turn reconciliation for this message is still
      // in flight, await the bounded reconciliation so we obtain the persisted server UUID.
      const pendingReconcile = pendingAbortReconcileRef.current[projectId];
      if (
        isAuthenticated &&
        !isServerUuid(effectiveMessageId) &&
        pendingReconcile &&
        (pendingReconcile.tempUserId === effectiveMessageId ||
          pendingReconcile.tempAssistantId === effectiveMessageId)
      ) {
        const reconciled = await pendingReconcile.promise;
        if (reconciled.reconciled) {
          if (pendingReconcile.tempUserId === effectiveMessageId && reconciled.serverUserId) {
            effectiveMessageId = reconciled.serverUserId;
            resolvedServerFromId = reconciled.serverUserId;
          } else if (
            pendingReconcile.tempAssistantId === effectiveMessageId &&
            reconciled.serverAssistantId
          ) {
            effectiveMessageId = reconciled.serverAssistantId;
            resolvedServerFromId = reconciled.serverAssistantId;
          }
        }
      }

      // Cancel any other in-flight abort reconciliation before truncating history
      cancelAbortedTurnReconciliation(projectId);

      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj) {
        return { ok: false, error: 'Project not found.' };
      }

      const idx = targetProj.messages.findIndex(
        (m) => m.id === effectiveMessageId || m.id === messageId
      );
      if (idx === -1) {
        return { ok: true, deletedCount: 0 };
      }

      let deletedCount = targetProj.messages.length - idx;
      if (isAuthenticated) {
        const serverFromId =
          resolvedServerFromId ??
          (isServerUuid(effectiveMessageId)
            ? effectiveMessageId
            : targetProj.messages.slice(idx).find((m) => isServerUuid(m.id))?.id);

        if (serverFromId) {
          setWorkspaceSaving(true);
          setWorkspaceError(null);
          try {
            const res = await deleteAiHistoryApi(projectId, { fromMessageId: serverFromId });
            deletedCount = res.deletedCount;
          } catch (err) {
            const message =
              err instanceof Error
                ? err.message
                : 'Failed to truncate AI conversation history on the server.';
            setWorkspaceError(message);
            return { ok: false, error: message };
          } finally {
            setWorkspaceSaving(false);
          }
        }
      }

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const nextIdx = p.messages.findIndex(
            (m) => m.id === effectiveMessageId || m.id === messageId
          );
          if (nextIdx === -1) return p;
          const trimmed = p.messages.slice(0, nextIdx);
          return {
            ...p,
            messages: trimmed,
            messageCount: trimmed.length,
            promptCount: trimmed.filter((m) => m.role === 'user').length,
          };
        }),
      }));

      return { ok: true, deletedCount };
    },
    [isAuthenticated, cancelAbortedTurnReconciliation]
  );

  const clearProjectMessages = useCallback(
    async (projectId: string): Promise<{ ok: boolean; deletedCount?: number; error?: string }> => {
      if (messageSyncTimersRef.current[projectId]) {
        clearTimeout(messageSyncTimersRef.current[projectId]);
        delete messageSyncTimersRef.current[projectId];
      }
      cancelAbortedTurnReconciliation(projectId);

      let deletedCount = 0;
      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        try {
          const res = await deleteAiHistoryApi(projectId);
          deletedCount = res.deletedCount;
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Failed to clear AI conversation history on the server.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        } finally {
          setWorkspaceSaving(false);
        }
      } else {
        const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
        deletedCount = targetProj?.messages.length ?? 0;
      }

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? { ...p, messages: [], messageCount: 0, promptCount: 0 }
            : p
        ),
      }));
      return { ok: true, deletedCount };
    },
    [isAuthenticated, cancelAbortedTurnReconciliation]
  );

  const applyPendingChanges = useCallback(
    async (
      projectId: string,
      messageId: string,
      pendingChangesOverride?: PendingChangeSet
    ): Promise<{ ok: boolean; changedPaths?: string[]; error?: string }> => {
      return executeApplyPendingChangesFlow({
        projectId,
        messageId,
        pendingChangesOverride,
        isAuthenticated,
        inFlightKeys: inFlightApplyKeysRef.current,
        getProject: (pid) => stateRef.current.projects.find((p) => p.id === pid),
        updateProject: (pid, updater) => {
          setState((prev) => ({
            ...prev,
            projects: prev.projects.map((p) => (p.id === pid ? updater(p) : p)),
          }));
        },
        setSaving: setWorkspaceSaving,
        setError: setWorkspaceError,
      });
    },
    [isAuthenticated]
  );

  const rejectPendingChanges = useCallback(
    async (projectId: string, messageId: string): Promise<{ ok: boolean; error?: string }> => {
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      const targetMsg = targetProj?.messages.find((m) => m.id === messageId);
      if (!targetProj || !targetMsg?.pendingChanges) {
        return { ok: false, error: 'No pending changes found to reject.' };
      }

      const previousStatus = targetMsg.pendingChanges.status;
      const updatedMessages = targetProj.messages.map((m) =>
        m.id === messageId && m.pendingChanges
          ? { ...m, pendingChanges: { ...m.pendingChanges, status: 'rejected' as const } }
          : m
      );

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, messages: updatedMessages } : p
        ),
      }));

      if (!isAuthenticated) {
        return { ok: true };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        if (isServerUuid(messageId)) {
          await updateAiMessageStatusApi(projectId, messageId, 'rejected');
        } else {
          await syncProjectMessagesApi(projectId, updatedMessages);
        }
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to persist rejected change status.';
        setWorkspaceError(message);
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  messages: p.messages.map((m) =>
                    m.id === messageId && m.pendingChanges
                      ? { ...m, pendingChanges: { ...m.pendingChanges, status: previousStatus } }
                      : m
                  ),
                }
              : p
          ),
        }));
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const saveVersionSnapshot = useCallback(
    async (projectId: string, label?: string): Promise<{ ok: boolean; error?: string }> => {
      const proj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!proj) return { ok: false, error: 'Project not found.' };

      if (!isAuthenticated) {
        const snapshot = createVersionSnapshot({
          label: label?.trim() || `v1.${proj.versions.length} Snapshot`,
          summary: 'Manual checkpoint saved from workspace',
          files: proj.files,
          modifiedFiles: proj.files.filter((f) => f.modified).map((f) => f.path),
        });
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId ? { ...p, versions: [snapshot, ...p.versions] } : p
          ),
        }));
        return { ok: true };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const created = await createProjectVersionApi(projectId, {
          label: label?.trim() || undefined,
          summary: 'Manual checkpoint saved from workspace',
          modifiedFiles: proj.files.filter((f) => f.modified).map((f) => f.path),
          files: proj.files.map((f) => ({
            path: f.path,
            content: f.content,
            language: f.language,
          })),
        });
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId ? { ...p, versions: [created, ...p.versions] } : p
          ),
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save version snapshot.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const restoreProjectVersion = useCallback(
    async (projectId: string, versionId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isAuthenticated) {
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => {
            if (p.id !== projectId) return p;
            const target = p.versions.find((v) => v.id === versionId);
            if (!target) return p;
            const restored = restoreVersionSnapshot(target);
            const checkpoint = createVersionSnapshot({
              label: `v1.${p.versions.length} Restored`,
              summary: `Restored from ${target.label}`,
              files: restored.files,
              modifiedFiles: target.modifiedFiles,
            });
            return {
              ...p,
              updatedAt: 'Just now',
              files: restored.files,
              folders: restored.folders,
              versions: [checkpoint, ...p.versions],
            };
          }),
        }));
        return { ok: true };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const { project: restoredProject } = await restoreProjectVersionApi(projectId, versionId);
        setState((prev) => ({
          ...prev,
          projects: prev.projects.map((p) => (p.id === projectId ? restoredProject : p)),
        }));
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to restore project version.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const updateProjectSettings = useCallback(
    async (
      projectId: string,
      settingsPatch: Partial<ProjectSettingsConfig>
    ): Promise<{ ok: boolean; settings?: ProjectSettingsConfig; error?: string }> => {
      if (settingsPatch.defaultModelId) {
        explicitModelByProjectRef.current.set(projectId, settingsPatch.defaultModelId);
      }

      if (!isAuthenticated) {
        let nextSettings: ProjectSettingsConfig | undefined;
        setState((prev) => ({
          ...prev,
          ...(settingsPatch.defaultModelId ? { selectedModel: settingsPatch.defaultModelId } : {}),
          projects: prev.projects.map((p) => {
            if (p.id !== projectId) return p;
            nextSettings = {
              ...(p.settings ?? { ...DEFAULT_PROJECT_SETTINGS, projectId }),
              ...settingsPatch,
              editorPreferences: {
                ...(p.settings?.editorPreferences ?? DEFAULT_PROJECT_SETTINGS.editorPreferences),
                ...(settingsPatch.editorPreferences ?? {}),
              },
            };
            return { ...p, settings: nextSettings, updatedAt: 'Just now' };
          }),
        }));
        return { ok: true, settings: nextSettings };
      }

      setWorkspaceSaving(true);
      setWorkspaceError(null);
      try {
        const saved = await updateProjectSettingsApi(projectId, settingsPatch);
        if (saved.defaultModelId) {
          explicitModelByProjectRef.current.set(projectId, saved.defaultModelId);
        }
        setState((prev) => ({
          ...prev,
          ...(saved.defaultModelId && prev.activeProjectId === projectId
            ? { selectedModel: saved.defaultModelId }
            : {}),
          projects: prev.projects.map((p) =>
            p.id === projectId ? { ...p, settings: saved } : p
          ),
        }));
        return { ok: true, settings: saved };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save project settings.';
        setWorkspaceError(message);
        return { ok: false, error: message };
      } finally {
        setWorkspaceSaving(false);
      }
    },
    [isAuthenticated]
  );

  const importLocalProjectsToAccount = useCallback(
    async (localIds?: string[]) => {
      if (!isAuthenticated) {
        return { ok: false, importedCount: 0, skippedCount: 0, error: 'Sign in required to import.' };
      }

      const rawLocalProjects = readLocalWorkspaceProjectsRaw();
      const targetSet = localIds && localIds.length > 0 ? new Set(localIds) : null;
      const importedMap = stateRef.current.user.importedLocalProjects ?? {};

      const selectedProjects = rawLocalProjects.filter((p) => {
        if (targetSet && !targetSet.has(p.id)) return false;
        return !importedMap[p.id];
      });

      if (selectedProjects.length === 0) {
        const res = {
          importedCount: 0,
          skippedCount: rawLocalProjects.length,
        };
        setImportLocalResult(res);
        return { ok: true, ...res };
      }

      setIsImportingLocal(true);
      setImportLocalResult(null);
      try {
        const result = await importLocalProjectsApi(selectedProjects);
        const nextCandidates = computeLocalMigrationCandidates(result.importedLocalProjects);
        setLocalImportCandidates(nextCandidates);
        setState((prev) => {
          const mergedProjects = [...result.importedProjects, ...prev.projects];
          return {
            ...prev,
            user: {
              ...prev.user,
              importedLocalProjects: result.importedLocalProjects,
            },
            projects: mergedProjects,
            activeProjectId:
              prev.activeProjectId || result.importedProjects[0]?.id || '',
          };
        });
        const summary = {
          importedCount: result.importedProjects.length,
          skippedCount: result.skippedLocalIds.length,
          error:
            result.failedProjects.length > 0
              ? result.failedProjects.map((f) => `${f.name}: ${f.error}`).join('; ')
              : undefined,
        };
        setImportLocalResult(summary);
        return { ok: result.failedProjects.length === 0, ...summary };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to import local projects.';
        setImportLocalResult({ importedCount: 0, skippedCount: 0, error: message });
        return { ok: false, importedCount: 0, skippedCount: 0, error: message };
      } finally {
        setIsImportingLocal(false);
      }
    },
    [isAuthenticated]
  );

  const dismissLocalImportBanner = useCallback(() => {
    setLocalImportDismissed(true);
    if (typeof window !== 'undefined' && authenticatedUserId) {
      window.localStorage.setItem(`${IMPORT_DISMISS_PREFIX}${authenticatedUserId}`, '1');
    }
  }, [authenticatedUserId]);

  const setGithubConnected = useCallback((connected: boolean) => {
    setState((prev) => ({ ...prev, githubConnected: connected }));
  }, []);

  const updateRepo = useCallback((repoId: string, updater: (repo: GitHubRepo) => GitHubRepo) => {
    setState((prev) => ({
      ...prev,
      githubRepos: prev.githubRepos.map((r) => (r.id === repoId ? updater(r) : r)),
    }));
  }, []);

  const linkProjectToRepo = useCallback(
    (projectId: string, link: ProjectGitHubLink | undefined) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                repoName: link ? link.fullName : p.repoName,
                branch: link ? link.branch : p.branch,
                githubLink: link,
                updatedAt: 'Just now',
              }
            : p
        ),
      }));
      if (isAuthenticated) {
        void updateProjectApi(projectId, {
          repoName: link ? link.fullName : null,
          branch: link ? link.branch : 'main',
        }).catch(() => {});
      }
    },
    [isAuthenticated]
  );

  const markProjectGitSynced = useCallback(
    (
      projectId: string,
      info: { commitSha: string; branch: string; syncedFileShas: Record<string, string> }
    ) => {
      const proj = stateRef.current.projects.find((p) => p.id === projectId);
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId || !p.githubLink) return p;
          const savedFiles = p.files.map((f) => ({
            ...f,
            modified: false,
            savedContent: f.content,
          }));
          return {
            ...p,
            branch: info.branch,
            updatedAt: 'Just now',
            files: savedFiles,
            githubLink: {
              ...p.githubLink,
              branch: info.branch,
              lastSyncedCommitSha: info.commitSha,
              lastSyncedAt: formatTimestampNow(),
              syncedFileShas: info.syncedFileShas,
            },
          };
        }),
      }));

      if (isAuthenticated && proj) {
        void saveProjectFilesBatchApi(projectId, {
          files: proj.files.map((f) => ({
            path: f.path,
            content: f.content,
            language: f.language,
          })),
          folders: proj.folders,
          createVersionSnapshot: false,
        }).catch(() => {});
      }
    },
    [isAuthenticated]
  );

  const applyPulledFilesToProject = useCallback(
    (
      projectId: string,
      resolvedFiles: Array<{ path: string; content: string }>,
      meta: {
        commitSha: string;
        branch: string;
        syncedFileShas: Record<string, string>;
        summary?: string;
      }
    ) => {
      const targetProj = stateRef.current.projects.find((p) => p.id === projectId);
      if (!targetProj) return;

      const nextFiles = resolvedFiles.map((rf) => {
        const clean = normalizeFilePath(rf.path);
        const existing = targetProj.files.find((f) => f.path === clean);
        if (existing) {
          return {
            ...existing,
            content: rf.content,
            savedContent: rf.content,
            modified: false,
            updatedAt: formatTimestampNow(),
          };
        }
        return createFileObject(clean, rf.content, false);
      });
      const folderSet = new Set(targetProj.folders);
      for (const f of nextFiles) {
        if (f.folder !== 'root') folderSet.add(f.folder);
      }
      const nextFolders = Array.from(folderSet);
      const snapshotLabel = `v1.${targetProj.versions.length} Git Pull (${meta.commitSha.slice(0, 7)})`;
      const snapshotSummary = meta.summary || `Pulled ${nextFiles.length} file(s) from ${meta.branch}`;
      const snapshot = createVersionSnapshot({
        label: snapshotLabel,
        summary: snapshotSummary,
        files: nextFiles,
        modifiedFiles: nextFiles.map((f) => f.path),
      });

      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                branch: meta.branch,
                updatedAt: 'Just now',
                files: nextFiles,
                folders: nextFolders,
                versions: [snapshot, ...p.versions],
                githubLink: p.githubLink
                  ? {
                      ...p.githubLink,
                      branch: meta.branch,
                      lastSyncedCommitSha: meta.commitSha,
                      lastSyncedAt: formatTimestampNow(),
                      syncedFileShas: meta.syncedFileShas,
                    }
                  : p.githubLink,
              }
            : p
        ),
      }));

      if (isAuthenticated) {
        void Promise.all([
          updateProjectApi(projectId, { branch: meta.branch }),
          saveProjectFilesBatchApi(projectId, {
            files: nextFiles.map((f) => ({
              path: f.path,
              content: f.content,
              language: f.language,
            })),
            folders: nextFolders,
            createVersionSnapshot: true,
            snapshotLabel,
            snapshotSummary,
          }),
        ]).catch(() => {});
      }
    },
    [isAuthenticated]
  );

  const addDeployment = useCallback(
    async (
      input:
        | DeploymentRecord
        | {
            projectId: string;
            projectName?: string;
            environment: 'Production' | 'Preview';
            branch?: string;
            mode?: 'vercel' | 'sandbox';
          }
    ): Promise<{ ok: boolean; deployment?: DeploymentRecord; error?: string }> => {
      const targetProject = stateRef.current.projects.find((p) => p.id === input.projectId);
      const branch = input.branch || targetProject?.branch || 'main';

      if (isAuthenticated) {
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        try {
          const saved = await triggerDeploymentApi({
            projectId: input.projectId,
            environment: input.environment,
            branch,
            mode: 'mode' in input ? input.mode : undefined,
          });
          setState((prev) => ({
            ...prev,
            deployments: [saved, ...prev.deployments.filter((d) => d.id !== saved.id)],
          }));
          return { ok: true, deployment: saved };
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Failed to trigger deployment.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        } finally {
          setWorkspaceSaving(false);
        }
      }

      const localRecord: DeploymentRecord =
        'logs' in input
          ? input
          : {
              id: `dep_${Date.now()}`,
              projectId: input.projectId,
              projectName: input.projectName || targetProject?.name || 'Workspace Project',
              environment: input.environment,
              branch,
              commitSha: Math.random().toString(16).slice(2, 9),
              status: 'Queued',
              duration: '0.0s',
              url: targetProject?.previewUrl || '',
              createdAt: 'Just now',
              logs: [
                `[${new Date().toTimeString().slice(0, 8)}] Queued ${input.environment.toLowerCase()} preview manifest`,
              ],
            };

      setState((prev) => ({
        ...prev,
        deployments: [localRecord, ...prev.deployments],
      }));
      return { ok: true, deployment: localRecord };
    },
    [isAuthenticated]
  );

  const addEnvVar = useCallback(
    async (
      item: Omit<EnvVariable, 'id' | 'updatedAt'> & { projectId?: string }
    ): Promise<{ ok: boolean; envVar?: EnvVariable; error?: string }> => {
      const resolvedProjectId =
        item.projectId ||
        stateRef.current.activeProjectId ||
        stateRef.current.projects[0]?.id ||
        '';

      if (isAuthenticated) {
        if (!resolvedProjectId) {
          const message = 'Create or select a project before adding environment variables.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        }
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        try {
          const saved = await upsertEnvVarApi(resolvedProjectId, {
            key: item.key,
            value: item.value,
            environment: item.environment,
            isSecret: item.isSecret ?? true,
          });
          setState((prev) => ({
            ...prev,
            envVars: [saved, ...prev.envVars.filter((v) => v.id !== saved.id)],
          }));
          return { ok: true, envVar: saved };
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Failed to save environment variable.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        } finally {
          setWorkspaceSaving(false);
        }
      }

      const localEnv: EnvVariable = {
        ...item,
        projectId: resolvedProjectId || undefined,
        id: `env_${Date.now()}`,
        updatedAt: 'Just now',
      };
      setState((prev) => ({
        ...prev,
        envVars: [localEnv, ...prev.envVars],
      }));
      return { ok: true, envVar: localEnv };
    },
    [isAuthenticated]
  );

  const deleteEnvVar = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (isAuthenticated) {
        const target = stateRef.current.envVars.find((v) => v.id === id);
        const projectId =
          target?.projectId ||
          stateRef.current.activeProjectId ||
          stateRef.current.projects[0]?.id ||
          '';
        if (!projectId) {
          const message = 'Unable to resolve parent project for environment variable deletion.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        }
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        try {
          await deleteEnvVarApi(projectId, id);
          setState((prev) => ({
            ...prev,
            envVars: prev.envVars.filter((v) => v.id !== id),
          }));
          return { ok: true };
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Failed to delete environment variable.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        } finally {
          setWorkspaceSaving(false);
        }
      }

      setState((prev) => ({
        ...prev,
        envVars: prev.envVars.filter((v) => v.id !== id),
      }));
      return { ok: true };
    },
    [isAuthenticated]
  );

  const addDomain = useCallback(
    async (
      domain: string,
      projectNameOrId: string
    ): Promise<{ ok: boolean; domain?: DomainRecord; error?: string }> => {
      const matchedProject =
        stateRef.current.projects.find(
          (p) => p.id === projectNameOrId || p.name === projectNameOrId
        ) ??
        stateRef.current.projects.find((p) => p.id === stateRef.current.activeProjectId) ??
        stateRef.current.projects[0];

      if (isAuthenticated) {
        if (!matchedProject?.id) {
          const message = 'Create or select a project before attaching a custom domain.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        }
        setWorkspaceSaving(true);
        setWorkspaceError(null);
        try {
          const saved = await addDomainApi(matchedProject.id, domain.trim());
          setState((prev) => ({
            ...prev,
            domains: [saved, ...prev.domains.filter((d) => d.id !== saved.id)],
          }));
          return { ok: true, domain: saved };
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Failed to attach custom domain.';
          setWorkspaceError(message);
          return { ok: false, error: message };
        } finally {
          setWorkspaceSaving(false);
        }
      }

      const localDom: DomainRecord = {
        id: `dom_${Date.now()}`,
        projectId: matchedProject?.id,
        domain: domain.trim(),
        projectName: matchedProject?.name || projectNameOrId,
        sslStatus: 'Pending DNS',
        target: 'cname.projectforge.dev',
      };
      setState((prev) => ({
        ...prev,
        domains: [localDom, ...prev.domains],
      }));
      return { ok: true, domain: localDom };
    },
    [isAuthenticated]
  );

  const toggleAuthProvider = useCallback((providerId: string) => {
    setState((prev) => ({
      ...prev,
      authProviders: prev.authProviders.map((p) =>
        p.id === providerId ? { ...p, enabled: !p.enabled } : p
      ),
    }));
  }, []);

  const updateAuthProviderConfig = useCallback(
    (providerId: string, patch: Partial<AuthProviderConfig>) => {
      setState((prev) => ({
        ...prev,
        authProviders: prev.authProviders.map((p) =>
          p.id === providerId ? { ...p, ...patch } : p
        ),
      }));
    },
    []
  );

  const updatePasswordPolicy = useCallback((patch: Partial<PasswordPolicyConfig>) => {
    setState((prev) => ({
      ...prev,
      passwordPolicy: { ...prev.passwordPolicy, ...patch },
    }));
  }, []);

  const setActiveDatabaseId = useCallback((databaseId: string) => {
    setState((prev) => ({ ...prev, activeDatabaseId: databaseId }));
  }, []);

  const createProjectDatabase = useCallback(
    (input: {
      projectId: string;
      name: string;
      schemaName: string;
      provider: DatabaseProviderId;
      region: string;
    }) => {
      const safeSchema = input.schemaName
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/^[^a-z_]+/, 'proj_');
      const newDb: ProjectDatabaseInstance = {
        id: `projdb_${input.projectId}_${Date.now()}`,
        scope: 'project',
        projectId: input.projectId,
        name: input.name.trim(),
        schemaName: safeSchema || `proj_${Date.now()}`,
        provider: input.provider,
        region: input.region,
        createdAt: new Date().toISOString().slice(0, 10),
        tables: [],
        migrations: [],
        queryHistory: [],
        activityLog: [
          {
            id: `act_${Date.now()}`,
            actor: 'Workspace Owner',
            action: 'database.created',
            target: input.name.trim(),
            status: 'Draft',
            timestamp: formatTimestampNow(),
          },
        ],
      };
      setState((prev) => ({
        ...prev,
        projectDatabases: [...prev.projectDatabases, newDb],
        activeDatabaseId: newDb.id,
      }));
      return newDb;
    },
    []
  );

  const updateDatabaseInstance = useCallback(
    (databaseId: string, updater: (db: ProjectDatabaseInstance) => ProjectDatabaseInstance) => {
      setState((prev) => ({
        ...prev,
        projectDatabases: prev.projectDatabases.map((db) =>
          db.id === databaseId ? updater(db) : db
        ),
      }));
    },
    []
  );

  const insertDbRow = useCallback(
    (tableId: string, row: Record<string, string | number | boolean | null>) => {
      setState((prev) => ({
        ...prev,
        dbTables: prev.dbTables.map((t) =>
          t.id === tableId ? { ...t, rowCount: t.rowCount + 1, rows: [row, ...t.rows] } : t
        ),
      }));
    },
    []
  );

  const resetDemoWorkspace = useCallback(() => {
    if (isAuthenticated) {
      // Never wipe Supabase user projects or re-inject mock projects for authenticated sessions
      return;
    }
    window.localStorage.removeItem(STORAGE_KEY);
    const resetProjects = hydrateProjects(INITIAL_PROJECTS);
    const resetDbs = buildInitialDatabases(resetProjects);
    setState({
      isAuthenticated: false,
      user: DEFAULT_USER,
      projects: resetProjects,
      activeProjectId: resetProjects[0].id,
      selectedModel: 'gemini-4-hydrogen',
      globalSettings: DEFAULT_PROJECT_SETTINGS,
      githubConnected: false,
      githubRepos: INITIAL_GITHUB_REPOS,
      deployments: INITIAL_DEPLOYMENTS,
      envVars: INITIAL_ENV_VARS,
      domains: INITIAL_DOMAINS,
      dbTables: INITIAL_DB_TABLES,
      projectDatabases: resetDbs,
      activeDatabaseId: resetDbs[0].id,
      authProviders: INITIAL_AUTH_PROVIDERS,
      passwordPolicy: DEFAULT_PASSWORD_POLICY,
      dbUsers: INITIAL_DB_USERS,
      storageBuckets: INITIAL_STORAGE_BUCKETS,
      apiConfigurations: [],
      activityLogs: [],
      vercelStatus: { configured: false, source: 'none', projectId: null, teamId: null },
    });
  }, [isAuthenticated]);

  return {
    ...state,
    aiModels,
    cloudProviders,
    projectsLoading,
    projectsError,
    activeProjectLoading,
    activeProjectError,
    activeProjectErrorCode,
    workspaceSaving,
    workspaceError,
    clearWorkspaceError,
    profileSaving,
    localImportCandidates,
    isImportingLocal,
    importLocalResult,
    localImportDismissed,
    refreshWorkspace: loadAuthenticatedWorkspace,
    openProject,
    signIn,
    signOut,
    updateUser,
    saveProfileAndPreferences,
    setActiveProject,
    setSelectedModel,
    createProject,
    updateProjectDetails,
    deleteProject,
    createFile,
    createFolder,
    renameFolder,
    deleteFolder,
    renameFile,
    deleteFile,
    updateProjectFile,
    saveSingleFile,
    markProjectSaved,
    appendProjectMessage,
    updateProjectMessage,
    reconcileProjectAiTurn,
    reconcileAbortedAiTurn,
    cancelAbortedTurnReconciliation,
    removeMessagesFrom,
    clearProjectMessages,
    applyPendingChanges,
    rejectPendingChanges,
    saveVersionSnapshot,
    restoreProjectVersion,
    updateProjectSettings,
    importLocalProjectsToAccount,
    dismissLocalImportBanner,
    setGithubConnected,
    updateRepo,
    linkProjectToRepo,
    markProjectGitSynced,
    applyPulledFilesToProject,
    addDeployment,
    addEnvVar,
    deleteEnvVar,
    addDomain,
    toggleAuthProvider,
    updateAuthProviderConfig,
    updatePasswordPolicy,
    setActiveDatabaseId,
    createProjectDatabase,
    updateDatabaseInstance,
    insertDbRow,
    resetDemoWorkspace,
  };
}
