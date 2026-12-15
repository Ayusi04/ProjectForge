import { useCallback, useEffect, useState } from 'react';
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
import { fetchAIProviders } from '../services/aiService';
import { fetchCloudProviders } from '../services/cloudExecutionService';
import {
  applyFileOperations,
  createFileObject,
  formatTimestampNow,
  normalizeFilePath,
  renameFileInList,
} from '../services/fileService';
import { buildNewProject } from '../services/projectService';
import { createVersionSnapshot, restoreVersionSnapshot } from '../services/versionService';
import type {
  AIModelId,
  AIModelOption,
  AuthProviderConfig,
  ChatMessage,
  CloudProviderInfo,
  DatabaseProviderId,
  DatabaseTable,
  DatabaseUserRecord,
  DeploymentRecord,
  DomainRecord,
  EnvVariable,
  GitHubRepo,
  PasswordPolicyConfig,
  Project,
  ProjectDatabaseInstance,
  ProjectFramework,
  ProjectGitHubLink,
  StorageBucket,
  UserProfile,
} from '../types';

const STORAGE_KEY = 'projectforge_workspace_v2';

const DEFAULT_PASSWORD_POLICY: PasswordPolicyConfig = {
  minLength: 8,
  requireUppercase: true,
  requireNumber: true,
  requireSymbol: false,
};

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
              actor: 'Daniel Vance',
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
  githubConnected: boolean;
  githubRepos: GitHubRepo[];
  deployments: DeploymentRecord[];
  envVars: EnvVariable[];
  domains: DomainRecord[];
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
    const existingVersions = Array.isArray(p.versions) && p.versions.length > 0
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

function getInitialState(): PersistedWorkspaceState {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
        if (parsed.projects && parsed.projects.length > 0) {
          const validModel = AI_MODELS.some((m) => m.id === parsed.selectedModel)
            ? (parsed.selectedModel as AIModelId)
            : 'gemini-4-hydrogen';
          const hydrated = hydrateProjects(parsed.projects);
          const defaultDbs = buildInitialDatabases(hydrated);
          return {
            isAuthenticated: parsed.isAuthenticated ?? false,
            user: parsed.user ?? DEFAULT_USER,
            projects: hydrated,
            activeProjectId: parsed.activeProjectId ?? hydrated[0].id,
            selectedModel: validModel,
            githubConnected: parsed.githubConnected ?? false,
            githubRepos: parsed.githubRepos ?? INITIAL_GITHUB_REPOS,
            deployments: parsed.deployments ?? INITIAL_DEPLOYMENTS,
            envVars: parsed.envVars ?? INITIAL_ENV_VARS,
            domains: parsed.domains ?? INITIAL_DOMAINS,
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
    githubConnected: false,
    githubRepos: INITIAL_GITHUB_REPOS,
    deployments: INITIAL_DEPLOYMENTS,
    envVars: INITIAL_ENV_VARS,
    domains: INITIAL_DOMAINS,
    dbTables: INITIAL_DB_TABLES,
    projectDatabases: initialDbs,
    activeDatabaseId: initialDbs[0].id,
    authProviders: INITIAL_AUTH_PROVIDERS,
    passwordPolicy: DEFAULT_PASSWORD_POLICY,
    dbUsers: INITIAL_DB_USERS,
    storageBuckets: INITIAL_STORAGE_BUCKETS,
  };
}

export function useProjectStore(isAuthenticated = false) {
  const [state, setState] = useState<PersistedWorkspaceState>(getInitialState);
  const [aiModels, setAiModels] = useState<AIModelOption[]>(AI_MODELS);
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

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    fetchAIProviders().then((models) => {
      if (!active) return;
      setAiModels(models);
      setState((prev) => {
        const current = models.find((m) => m.id === prev.selectedModel);
        if (current && current.optional && !current.configured) {
          const fallback =
            models.find((m) => m.isDefault && m.configured) ??
            models.find((m) => m.provider === 'gemini') ??
            models[0];
          if (fallback) {
            return { ...prev, selectedModel: fallback.id };
          }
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

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
  }, [state]);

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
    setState((prev) => ({ ...prev, isAuthenticated: false }));
  }, []);

  const updateUser = useCallback((patch: Partial<UserProfile>) => {
    setState((prev) => ({
      ...prev,
      user: { ...prev.user, ...patch },
    }));
  }, []);

  const setActiveProject = useCallback((projectId: string) => {
    setState((prev) => ({ ...prev, activeProjectId: projectId }));
  }, []);

  const setSelectedModel = useCallback((modelId: AIModelId) => {
    setState((prev) => ({ ...prev, selectedModel: modelId }));
  }, []);

  const createProject = useCallback(
    (input: {
      name: string;
      description: string;
      framework: ProjectFramework;
      previewVariant?: Project['previewVariant'];
    }): Project => {
      const newProject = buildNewProject(input);
      setState((prev) => ({
        ...prev,
        projects: [newProject, ...prev.projects],
        activeProjectId: newProject.id,
      }));
      return newProject;
    },
    []
  );

  const createFile = useCallback((projectId: string, rawPath: string, content = '') => {
    const clean = normalizeFilePath(rawPath);
    if (!clean) return null;
    const newFile = createFileObject(clean, content, true);

    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        if (p.files.some((f) => f.path === newFile.path)) return p;
        const nextFolders =
          newFile.folder !== 'root' && !p.folders.includes(newFile.folder)
            ? [...p.folders, newFile.folder]
            : p.folders;
        return {
          ...p,
          updatedAt: 'Just now',
          folders: nextFolders,
          files: [...p.files, newFile],
        };
      }),
    }));
    return newFile.path;
  }, []);

  const createFolder = useCallback((projectId: string, rawFolderPath: string) => {
    const clean = normalizeFilePath(rawFolderPath);
    if (!clean) return;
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
  }, []);

  const renameFile = useCallback((projectId: string, oldPath: string, newRawPath: string) => {
    let resultingPath = oldPath;
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const { files, newPath } = renameFileInList(p.files, oldPath, newRawPath);
        resultingPath = newPath;
        const renamed = files.find((f) => f.path === newPath);
        const nextFolders =
          renamed && renamed.folder !== 'root' && !p.folders.includes(renamed.folder)
            ? [...p.folders, renamed.folder]
            : p.folders;
        return { ...p, updatedAt: 'Just now', folders: nextFolders, files };
      }),
    }));
    return resultingPath;
  }, []);

  const deleteFile = useCallback((projectId: string, targetPath: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              updatedAt: 'Just now',
              files: p.files.filter((f) => f.path !== targetPath),
            }
          : p
      ),
    }));
  }, []);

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

  const saveSingleFile = useCallback((projectId: string, filePath: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              updatedAt: 'Just now',
              files: p.files.map((f) =>
                f.path === filePath
                  ? { ...f, modified: false, savedContent: f.content, updatedAt: formatTimestampNow() }
                  : f
              ),
            }
          : p
      ),
    }));
  }, []);

  const markProjectSaved = useCallback((projectId: string, createSnapshot = true) => {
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
  }, []);

  const appendProjectMessage = useCallback((projectId: string, message: ChatMessage) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? { ...p, updatedAt: 'Just now', messages: [...p.messages, message] }
          : p
      ),
    }));
  }, []);

  const updateProjectMessage = useCallback(
    (projectId: string, messageId: string, updater: (msg: ChatMessage) => ChatMessage) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                messages: p.messages.map((m) => (m.id === messageId ? updater(m) : m)),
              }
            : p
        ),
      }));
    },
    []
  );

  const removeMessagesFrom = useCallback((projectId: string, messageId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const idx = p.messages.findIndex((m) => m.id === messageId);
        if (idx === -1) return p;
        return {
          ...p,
          messages: p.messages.slice(0, idx),
        };
      }),
    }));
  }, []);

  const clearProjectMessages = useCallback((projectId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId ? { ...p, messages: [] } : p
      ),
    }));
  }, []);

  const applyPendingChanges = useCallback((projectId: string, messageId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const msg = p.messages.find((m) => m.id === messageId);
        if (!msg?.pendingChanges || msg.pendingChanges.status === 'applied') return p;

        const { files, folders, changedPaths } = applyFileOperations(
          p.files,
          p.folders,
          msg.pendingChanges.operations
        );

        const snapshot = createVersionSnapshot({
          label: `v1.${p.versions.length} AI ${msg.pendingChanges.mode === 'create' ? 'Scaffold' : 'Edit'}`,
          summary: msg.pendingChanges.summary,
          files,
          modifiedFiles: changedPaths,
        });

        return {
          ...p,
          status: 'Ready',
          updatedAt: 'Just now',
          files,
          folders,
          versions: [snapshot, ...p.versions],
          messages: p.messages.map((m) =>
            m.id === messageId && m.pendingChanges
              ? {
                  ...m,
                  changedFiles: changedPaths,
                  pendingChanges: { ...m.pendingChanges, status: 'applied' },
                }
              : m
          ),
        };
      }),
    }));
  }, []);

  const rejectPendingChanges = useCallback((projectId: string, messageId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              messages: p.messages.map((m) =>
                m.id === messageId && m.pendingChanges
                  ? { ...m, pendingChanges: { ...m.pendingChanges, status: 'rejected' } }
                  : m
              ),
            }
          : p
      ),
    }));
  }, []);

  const saveVersionSnapshot = useCallback((projectId: string, label?: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const snapshot = createVersionSnapshot({
          label: label?.trim() || `v1.${p.versions.length} Snapshot`,
          summary: 'Manual checkpoint saved from workspace',
          files: p.files,
          modifiedFiles: p.files.filter((f) => f.modified).map((f) => f.path),
        });
        return {
          ...p,
          versions: [snapshot, ...p.versions],
        };
      }),
    }));
  }, []);

  const restoreProjectVersion = useCallback((projectId: string, versionId: string) => {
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
  }, []);

  const setGithubConnected = useCallback((connected: boolean) => {
    setState((prev) => ({ ...prev, githubConnected: connected }));
  }, []);

  const updateRepo = useCallback((repoId: string, updater: (repo: GitHubRepo) => GitHubRepo) => {
    setState((prev) => ({
      ...prev,
      githubRepos: prev.githubRepos.map((r) => (r.id === repoId ? updater(r) : r)),
    }));
  }, []);

  const linkProjectToRepo = useCallback((projectId: string, link: ProjectGitHubLink | undefined) => {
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
  }, []);

  const markProjectGitSynced = useCallback(
    (
      projectId: string,
      info: { commitSha: string; branch: string; syncedFileShas: Record<string, string> }
    ) => {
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
    },
    []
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
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const nextFiles = resolvedFiles.map((rf) => {
            const clean = normalizeFilePath(rf.path);
            const existing = p.files.find((f) => f.path === clean);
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
          const folderSet = new Set(p.folders);
          for (const f of nextFiles) {
            if (f.folder !== 'root') folderSet.add(f.folder);
          }
          const snapshot = createVersionSnapshot({
            label: `v1.${p.versions.length} Git Pull (${meta.commitSha.slice(0, 7)})`,
            summary: meta.summary || `Pulled ${nextFiles.length} file(s) from ${meta.branch}`,
            files: nextFiles,
            modifiedFiles: nextFiles.map((f) => f.path),
          });
          return {
            ...p,
            branch: meta.branch,
            updatedAt: 'Just now',
            files: nextFiles,
            folders: Array.from(folderSet),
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
          };
        }),
      }));
    },
    []
  );

  const addDeployment = useCallback((record: DeploymentRecord) => {
    setState((prev) => ({
      ...prev,
      deployments: [record, ...prev.deployments],
    }));
  }, []);

  const addEnvVar = useCallback((item: Omit<EnvVariable, 'id' | 'updatedAt'>) => {
    setState((prev) => ({
      ...prev,
      envVars: [
        { ...item, id: `env_${Date.now()}`, updatedAt: 'Just now' },
        ...prev.envVars,
      ],
    }));
  }, []);

  const deleteEnvVar = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      envVars: prev.envVars.filter((v) => v.id !== id),
    }));
  }, []);

  const addDomain = useCallback((domain: string, projectName: string) => {
    setState((prev) => ({
      ...prev,
      domains: [
        {
          id: `dom_${Date.now()}`,
          domain: domain.trim(),
          projectName,
          sslStatus: 'Pending DNS',
          target: 'cname.projectforge.dev',
        },
        ...prev.domains,
      ],
    }));
  }, []);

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

  const insertDbRow = useCallback((tableId: string, row: Record<string, string | number | boolean | null>) => {
    setState((prev) => ({
      ...prev,
      dbTables: prev.dbTables.map((t) =>
        t.id === tableId
          ? { ...t, rowCount: t.rowCount + 1, rows: [row, ...t.rows] }
          : t
      ),
    }));
  }, []);

  const resetDemoWorkspace = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    const resetProjects = hydrateProjects(INITIAL_PROJECTS);
    const resetDbs = buildInitialDatabases(resetProjects);
    setState({
      isAuthenticated: true,
      user: DEFAULT_USER,
      projects: resetProjects,
      activeProjectId: resetProjects[0].id,
      selectedModel: 'gemini-4-hydrogen',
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
    });
  }, []);

  return {
    ...state,
    aiModels,
    cloudProviders,
    signIn,
    signOut,
    updateUser,
    setActiveProject,
    setSelectedModel,
    createProject,
    createFile,
    createFolder,
    renameFile,
    deleteFile,
    updateProjectFile,
    saveSingleFile,
    markProjectSaved,
    appendProjectMessage,
    updateProjectMessage,
    removeMessagesFrom,
    clearProjectMessages,
    applyPendingChanges,
    rejectPendingChanges,
    saveVersionSnapshot,
    restoreProjectVersion,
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
