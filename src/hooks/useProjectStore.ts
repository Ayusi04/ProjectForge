import { useCallback, useEffect, useState } from 'react';
import {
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
import type {
  AIModelId,
  AuthProviderConfig,
  ChatMessage,
  DatabaseTable,
  DatabaseUserRecord,
  DeploymentRecord,
  DomainRecord,
  EnvVariable,
  GitHubRepo,
  Project,
  ProjectFramework,
  StorageBucket,
  UserProfile,
} from '../types';

const STORAGE_KEY = 'projectforge_workspace_v1';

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
  authProviders: AuthProviderConfig[];
  dbUsers: DatabaseUserRecord[];
  storageBuckets: StorageBucket[];
}

function getInitialState(): PersistedWorkspaceState {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
        if (parsed.projects && parsed.projects.length > 0) {
          return {
            isAuthenticated: parsed.isAuthenticated ?? false,
            user: parsed.user ?? DEFAULT_USER,
            projects: parsed.projects,
            activeProjectId: parsed.activeProjectId ?? parsed.projects[0].id,
            selectedModel: parsed.selectedModel ?? 'forge-sonnet-4',
            githubConnected: parsed.githubConnected ?? false,
            githubRepos: parsed.githubRepos ?? INITIAL_GITHUB_REPOS,
            deployments: parsed.deployments ?? INITIAL_DEPLOYMENTS,
            envVars: parsed.envVars ?? INITIAL_ENV_VARS,
            domains: parsed.domains ?? INITIAL_DOMAINS,
            dbTables: parsed.dbTables ?? INITIAL_DB_TABLES,
            authProviders: parsed.authProviders ?? INITIAL_AUTH_PROVIDERS,
            dbUsers: parsed.dbUsers ?? INITIAL_DB_USERS,
            storageBuckets: parsed.storageBuckets ?? INITIAL_STORAGE_BUCKETS,
          };
        }
      }
    } catch {
      // Fall back cleanly to initial sample state
    }
  }

  return {
    isAuthenticated: false,
    user: DEFAULT_USER,
    projects: INITIAL_PROJECTS,
    activeProjectId: INITIAL_PROJECTS[0].id,
    selectedModel: 'forge-sonnet-4',
    githubConnected: false,
    githubRepos: INITIAL_GITHUB_REPOS,
    deployments: INITIAL_DEPLOYMENTS,
    envVars: INITIAL_ENV_VARS,
    domains: INITIAL_DOMAINS,
    dbTables: INITIAL_DB_TABLES,
    authProviders: INITIAL_AUTH_PROVIDERS,
    dbUsers: INITIAL_DB_USERS,
    storageBuckets: INITIAL_STORAGE_BUCKETS,
  };
}

export function useProjectStore() {
  const [state, setState] = useState<PersistedWorkspaceState>(getInitialState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
  }, [state]);

  const signIn = useCallback((name?: string, email?: string) => {
    setState((prev) => ({
      ...prev,
      isAuthenticated: true,
      user: {
        ...prev.user,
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
      const slug =
        input.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'untitled-project';
      const id = `proj_${Date.now()}`;
      const newProject: Project = {
        id,
        name: input.name.trim(),
        slug,
        description: input.description.trim() || 'Full-stack workspace scaffolded with ProjectForge AI.',
        framework: input.framework,
        status: 'Draft',
        updatedAt: 'Just now',
        previewUrl: `https://${slug}.preview.projectforge.dev`,
        branch: 'main',
        repoName: `northstar/${slug}`,
        previewVariant: input.previewVariant ?? 'custom',
        files: [
          {
            id: `${id}_app`,
            name: 'App.tsx',
            path: 'src/App.tsx',
            folder: 'src',
            language: 'tsx',
            modified: false,
            updatedAt: 'Just now',
            content: `export function App() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-semibold tracking-tight">${input.name.trim()}</h1>
        <p className="text-sm text-zinc-400 mt-2">
          ${input.description.trim() || 'Workspace initialized and ready for prompt-driven iteration.'}
        </p>
      </div>
    </main>
  );
}`,
          },
          {
            id: `${id}_css`,
            name: 'index.css',
            path: 'src/index.css',
            folder: 'src',
            language: 'css',
            modified: false,
            updatedAt: 'Just now',
            content: `@import "tailwindcss";\n\nbody {\n  background: #09090b;\n  color: #f4f4f5;\n}`,
          },
          {
            id: `${id}_pkg`,
            name: 'package.json',
            path: 'package.json',
            folder: 'root',
            language: 'json',
            modified: false,
            updatedAt: 'Just now',
            content: `{\n  "name": "${slug}",\n  "version": "0.1.0",\n  "private": true\n}`,
          },
        ],
        messages: [
          {
            id: `msg_${Date.now()}`,
            role: 'assistant',
            modelId: state.selectedModel,
            timestamp: 'Just now',
            content: `Initialized "${input.name.trim()}" (${input.framework}). Describe what you would like to add to the interface or schema below.`,
          },
        ],
      };

      setState((prev) => ({
        ...prev,
        projects: [newProject, ...prev.projects],
        activeProjectId: id,
      }));
      return newProject;
    },
    [state.selectedModel]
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
                ? { ...f, content: nextContent, modified: markModified, updatedAt: 'Just now' }
                : f
            ),
          };
        }),
      }));
    },
    []
  );

  const markProjectSaved = useCallback((projectId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              updatedAt: 'Just now',
              files: p.files.map((f) => ({ ...f, modified: false })),
            }
          : p
      ),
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

  const setGithubConnected = useCallback((connected: boolean) => {
    setState((prev) => ({ ...prev, githubConnected: connected }));
  }, []);

  const updateRepo = useCallback((repoId: string, updater: (repo: GitHubRepo) => GitHubRepo) => {
    setState((prev) => ({
      ...prev,
      githubRepos: prev.githubRepos.map((r) => (r.id === repoId ? updater(r) : r)),
    }));
  }, []);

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
    setState({
      isAuthenticated: true,
      user: DEFAULT_USER,
      projects: INITIAL_PROJECTS,
      activeProjectId: INITIAL_PROJECTS[0].id,
      selectedModel: 'forge-sonnet-4',
      githubConnected: false,
      githubRepos: INITIAL_GITHUB_REPOS,
      deployments: INITIAL_DEPLOYMENTS,
      envVars: INITIAL_ENV_VARS,
      domains: INITIAL_DOMAINS,
      dbTables: INITIAL_DB_TABLES,
      authProviders: INITIAL_AUTH_PROVIDERS,
      dbUsers: INITIAL_DB_USERS,
      storageBuckets: INITIAL_STORAGE_BUCKETS,
    });
  }, []);

  return {
    ...state,
    signIn,
    signOut,
    updateUser,
    setActiveProject,
    setSelectedModel,
    createProject,
    updateProjectFile,
    markProjectSaved,
    appendProjectMessage,
    setGithubConnected,
    updateRepo,
    addDeployment,
    addEnvVar,
    deleteEnvVar,
    addDomain,
    toggleAuthProvider,
    insertDbRow,
    resetDemoWorkspace,
  };
}
