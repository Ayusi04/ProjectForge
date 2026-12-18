import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FolderKanban, Loader2, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { CreateProjectModal, type CreateProjectModalResult } from './components/ui/CreateProjectModal';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { useNavigation } from './hooks/useNavigation';
import { useProjectStore } from './hooks/useProjectStore';
import { getSupabaseBrowserClient } from './lib/supabaseClient';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { BillingDashboardPage } from './pages/BillingDashboardPage';
import { BuilderWorkspacePage } from './pages/BuilderWorkspacePage';
import { DashboardOverviewPage } from './pages/DashboardOverviewPage';
import { DatabasePage } from './pages/DatabasePage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { GitHubPage } from './pages/GitHubPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { LandingPage } from './pages/LandingPage';
import { PricingPage } from './pages/PricingPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { getAuthAccessToken, signOutClient } from './services/authClientService';
import { fetchAuthSession, syncWorkspaceMetrics } from './services/billingService';
import { fetchProjectByIdApi } from './services/workspaceApiService';
import type { ProjectFramework, ProjectStatus, ServerSessionUser } from './types';

interface WorkspaceNotice {
  type: 'success' | 'error';
  message: string;
  isQuotaError?: boolean;
}

export default function App() {
  const { route, navigate } = useNavigation();
  const [serverUser, setServerUser] = useState<ServerSessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const store = useProjectStore(Boolean(serverUser), serverUser?.userId);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<WorkspaceNotice | null>(null);

  const sidebarActiveProject =
    store.projects.find((p) => p.id === store.activeProjectId) ?? store.projects[0] ?? null;

  const builderProject =
    route.name === 'builder' && route.projectId
      ? (store.projects.find((p) => p.id === route.projectId) ?? null)
      : null;

  const syncVerifiedSession = useCallback(async () => {
    const token = await getAuthAccessToken();
    if (!token) {
      setServerUser(null);
      store.signOut();
      return null;
    }
    const res = await fetchAuthSession();
    if (res.ok && res.data?.authenticated && res.data.user) {
      setServerUser(res.data.user);
      store.signIn(res.data.user.displayName, res.data.user.email, res.data.user.userId);
      return res.data.user;
    }
    setServerUser(null);
    store.signOut();
    return null;
  }, [store.signIn, store.signOut]);

  // Restore Supabase Auth session, listen for token refreshes / recovery / sign-out
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    const initAuth = async () => {
      const supabase = await getSupabaseBrowserClient();
      if (supabase) {
        const { data } = supabase.auth.onAuthStateChange((event) => {
          if (!active) return;
          if (event === 'PASSWORD_RECOVERY') {
            setRecoveryMode(true);
            return;
          }
          if (event === 'SIGNED_OUT') {
            setRecoveryMode(false);
            setServerUser(null);
            store.signOut();
            return;
          }
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            void syncVerifiedSession();
          }
        });
        unsubscribe = () => data.subscription.unsubscribe();
      }

      await syncVerifiedSession();
      if (active) {
        setAuthReady(true);
      }
    };

    void initAuth();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [syncVerifiedSession, store.signOut]);

  // Auto-dismiss success notices cleanly
  useEffect(() => {
    if (!workspaceNotice || workspaceNotice.type !== 'success') return;
    const timer = window.setTimeout(() => setWorkspaceNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [workspaceNotice]);

  // Hydrate fresh project data from Supabase whenever entering or refreshing a builder URL
  const builderRouteProjectId = route.name === 'builder' ? route.projectId : '';
  useEffect(() => {
    if (!serverUser || route.name !== 'builder') return;
    if (!builderRouteProjectId) return;
    void store.openProject(builderRouteProjectId);
  }, [serverUser, route.name, builderRouteProjectId, store.openProject]);

  // Keep server-side project count and workspace storage metrics synchronized for signed-in users
  useEffect(() => {
    if (!serverUser || store.projectsLoading) return;
    const totalBytes = store.projects.reduce(
      (sum, proj) => sum + proj.files.reduce((fSum, f) => fSum + (f.content?.length ?? 0), 0),
      0
    );
    const storageMb = Number((totalBytes / (1024 * 1024)).toFixed(3));
    void syncWorkspaceMetrics({
      projectCount: store.projects.length,
      storageMb,
    });
  }, [serverUser, store.projects, store.projectsLoading]);

  const handlePlanUpdated = useCallback(
    (planName: string) => {
      const normalized =
        planName.toLowerCase() === 'enterprise'
          ? 'Team'
          : planName.toLowerCase() === 'pro'
            ? 'Pro'
            : 'Starter';
      if (store.user.plan !== normalized) {
        void store.updateUser({ plan: normalized });
      }
    },
    [store]
  );

  const handleOpenProject = (projectId: string) => {
    if (!projectId) return;
    setWorkspaceNotice(null);
    store.setActiveProject(projectId);
    navigate({ name: 'builder', projectId });
  };

  const handleCreateProject = async (input: {
    name: string;
    description: string;
    framework: ProjectFramework;
  }): Promise<CreateProjectModalResult | void> => {
    const res = await store.createProject(input);
    if (res.error || !res.project) {
      return {
        error: res.error || 'Failed to create project.',
        code: res.code,
      };
    }
    setWorkspaceNotice({
      type: 'success',
      message: `Created project "${res.project.name}".`,
    });
    navigate({ name: 'builder', projectId: res.project.id });
  };

  const handleCreateWithPrompt = async (
    promptText: string,
    framework: ProjectFramework = 'React + Vite'
  ) => {
    setWorkspaceNotice(null);
    const words = promptText.trim().split(/\s+/).slice(0, 4).join(' ');
    const name = words.length > 0 ? words : 'New AI Project';
    const res = await store.createProject({
      name,
      description: promptText,
      framework,
      initialPrompt: promptText,
    });
    if (res.error || !res.project) {
      setWorkspaceNotice({
        type: 'error',
        message: res.error || 'Failed to create project.',
        isQuotaError: res.code === 'PROJECT_LIMIT_EXCEEDED',
      });
      return;
    }
    setWorkspaceNotice({
      type: 'success',
      message: `Created project "${res.project.name}".`,
    });
    navigate({ name: 'builder', projectId: res.project.id });
  };

  const handleUseTemplate = async (template: {
    name: string;
    description: string;
    framework: ProjectFramework;
    previewVariant: 'ledger' | 'commerce' | 'telemetry';
  }) => {
    setWorkspaceNotice(null);
    const res = await store.createProject({
      name: template.name,
      description: template.description,
      framework: template.framework,
      previewVariant: template.previewVariant,
    });
    if (res.error || !res.project) {
      setWorkspaceNotice({
        type: 'error',
        message: res.error || 'Failed to create project from template.',
        isQuotaError: res.code === 'PROJECT_LIMIT_EXCEEDED',
      });
      return;
    }
    setWorkspaceNotice({
      type: 'success',
      message: `Created "${res.project.name}" from template.`,
    });
    navigate({ name: 'builder', projectId: res.project.id });
  };

  const handleDuplicateProject = async (
    projectId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const cachedSource = store.projects.find((p) => p.id === projectId);
    if (!cachedSource) {
      const msg = 'Project not found.';
      setWorkspaceNotice({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }
    setWorkspaceNotice(null);

    let fullSource = cachedSource;
    if (serverUser && (!cachedSource.hydrated || cachedSource.files.length === 0)) {
      try {
        fullSource = await fetchProjectByIdApi(projectId);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load source project files to duplicate.';
        setWorkspaceNotice({ type: 'error', message: msg });
        return { ok: false, error: msg };
      }
    }

    const res = await store.createProject({
      name: `${fullSource.name} Copy`,
      description: fullSource.description,
      framework: fullSource.framework,
      previewVariant: fullSource.previewVariant,
      folders: fullSource.folders,
      files: fullSource.files.map((f) => ({
        path: f.path,
        content: f.content,
        language: f.language,
      })),
    });
    if (res.error || !res.project) {
      const msg = res.error || 'Failed to duplicate project.';
      setWorkspaceNotice({
        type: 'error',
        message: msg,
        isQuotaError: res.code === 'PROJECT_LIMIT_EXCEEDED',
      });
      return { ok: false, error: msg };
    }
    setWorkspaceNotice({
      type: 'success',
      message: `Duplicated "${fullSource.name}" as "${res.project.name}".`,
    });
    navigate({ name: 'builder', projectId: res.project.id });
    return { ok: true };
  };

  const handleUpdateProject = async (
    projectId: string,
    patch: Partial<{
      name: string;
      description: string;
      framework: ProjectFramework;
      status: ProjectStatus;
      branch: string;
      repoName: string | null;
    }>
  ) => {
    const res = await store.updateProjectDetails(projectId, patch);
    if (res.ok && res.project) {
      setWorkspaceNotice({
        type: 'success',
        message: `Updated project "${res.project.name}".`,
      });
    } else if (res.error) {
      setWorkspaceNotice({
        type: 'error',
        message: res.error,
      });
    }
    return res;
  };

  const handleDeleteProject = async (projectId: string) => {
    const targetName = store.projects.find((p) => p.id === projectId)?.name ?? 'project';
    const res = await store.deleteProject(projectId);
    if (res.ok) {
      setWorkspaceNotice({
        type: 'success',
        message: `Deleted "${targetName}".`,
      });
      if (route.name === 'builder' && route.projectId === projectId) {
        navigate({ name: 'projects' });
      }
    } else if (res.error) {
      setWorkspaceNotice({
        type: 'error',
        message: res.error,
      });
    }
    return res;
  };

  if (recoveryMode) {
    return (
      <AuthPage
        mode="login"
        recoveryMode
        onSwitchMode={(nextMode) => navigate({ name: nextMode })}
        onBackToLanding={() => {
          setRecoveryMode(false);
          navigate({ name: 'landing' });
        }}
        onRecoveryComplete={() => setRecoveryMode(false)}
        onAuthenticate={async () => {
          await syncVerifiedSession();
          navigate({ name: 'dashboard' });
        }}
      />
    );
  }

  if (route.name === 'landing') {
    return (
      <LandingPage
        isAuthenticated={Boolean(serverUser)}
        onGetStarted={() =>
          navigate(serverUser ? { name: 'dashboard' } : { name: 'register' })
        }
        onLogin={() => navigate({ name: 'login' })}
        onOpenDemoBuilder={() =>
          navigate(
            serverUser
              ? sidebarActiveProject
                ? { name: 'builder', projectId: sidebarActiveProject.id }
                : { name: 'projects' }
              : { name: 'login' }
          )
        }
        onViewFullPricing={() => navigate({ name: 'pricing' })}
      />
    );
  }

  if (route.name === 'login' || route.name === 'register') {
    return (
      <AuthPage
        mode={route.name}
        onSwitchMode={(nextMode) => navigate({ name: nextMode })}
        onBackToLanding={() => navigate({ name: 'landing' })}
        onAuthenticate={async () => {
          const verified = await syncVerifiedSession();
          if (verified) {
            navigate({ name: 'dashboard' });
          }
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#080817] text-slate-200 flex items-center justify-center text-sm">
        Verifying session...
      </div>
    );
  }

  if (route.name === 'pricing' && !serverUser) {
    return (
      <div className="min-h-screen bg-[#080817] text-slate-100 px-6 py-10">
        <div className="max-w-7xl mx-auto mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate({ name: 'landing' })}
            className="text-xs font-medium text-[#B6A8D9] hover:text-white transition-colors"
          >
            &larr; Back to Home
          </button>
          <button
            type="button"
            onClick={() => navigate({ name: 'login' })}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#211638] border border-white/10 text-white hover:border-[#8257FF]/50 transition-colors"
          >
            Sign In
          </button>
        </div>
        <PricingPage
          isAuthenticated={false}
          onNavigate={navigate}
          onPlanUpdated={handlePlanUpdated}
        />
      </div>
    );
  }

  // Enforce authentication for all workspace, builder, billing, database, and admin routes
  if (!serverUser) {
    return (
      <AuthPage
        mode="login"
        onSwitchMode={(nextMode) => navigate({ name: nextMode })}
        onBackToLanding={() => navigate({ name: 'landing' })}
        onAuthenticate={async () => {
          await syncVerifiedSession();
        }}
      />
    );
  }

  if (route.name === 'builder') {
    const isHydratingTarget =
      Boolean(route.projectId) &&
      store.activeProjectLoading &&
      (!builderProject || !builderProject.hydrated);

    if (!route.projectId || isHydratingTarget || !builderProject || !builderProject.hydrated) {
      const isForbidden = store.activeProjectErrorCode === 'PROJECT_FORBIDDEN';
      const isNotFound =
        store.activeProjectErrorCode === 'PROJECT_NOT_FOUND' ||
        store.activeProjectErrorCode === 'INVALID_UUID';
      const showLoading =
        isHydratingTarget ||
        (Boolean(route.projectId) && store.projectsLoading && !store.activeProjectError);

      return (
        <div className="min-h-screen bg-[#080817] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl pf-panel border border-[#8257FF]/25 p-7 text-center space-y-4">
            {showLoading ? (
              <>
                <Loader2 className="w-8 h-8 text-[#42B9FF] animate-spin mx-auto" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Loading Project Workspace...
                </h2>
                <p className="text-xs text-[#A99FD1]">
                  Hydrating files, version history, and settings from Supabase.
                </p>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[#8257FF]/15 border border-[#8257FF]/35 flex items-center justify-center mx-auto text-[#42B9FF]">
                  {isForbidden ? (
                    <ShieldAlert className="w-5 h-5 text-[#C4B5FD]" />
                  ) : (
                    <FolderKanban className="w-5 h-5" />
                  )}
                </div>
                <h2 className="font-display text-lg font-semibold text-white">
                  {!route.projectId
                    ? 'No Active Project Selected'
                    : isForbidden
                      ? 'Project Access Denied'
                      : isNotFound
                        ? 'Project Not Found'
                        : 'Unable to Open Project'}
                </h2>
                <p className="text-xs text-[#A99FD1] leading-relaxed">
                  {!route.projectId
                    ? store.projectsError ||
                      'Create a new Supabase-backed project or choose one from your workspace.'
                    : store.activeProjectError ||
                      'This project could not be loaded. It may have been deleted or belongs to another account.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  {route.projectId && !isForbidden && !isNotFound && (
                    <button
                      type="button"
                      onClick={() => void store.openProject(route.projectId)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#42B9FF]/15 border border-[#42B9FF]/40 text-white hover:bg-[#42B9FF]/25 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(true)}
                    className="btn-purple-gradient inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Project</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ name: 'projects' })}
                    className="px-4 py-2 text-xs font-medium rounded-xl bg-[#0B0B1B] border border-white/[0.1] text-[#A99FD1] hover:text-white hover:border-[#8257FF]/45 transition-colors"
                  >
                    Back to Projects
                  </button>
                </div>
              </>
            )}
          </div>
          <CreateProjectModal
            open={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
            onCreate={handleCreateProject}
            onUpgradePlan={() => navigate({ name: 'pricing' })}
          />
        </div>
      );
    }

    return (
      <BuilderWorkspacePage
        project={builderProject}
        projects={store.projects}
        models={store.aiModels}
        cloudProviders={store.cloudProviders}
        selectedModel={store.selectedModel}
        focusPanel={route.focusPanel}
        isSaving={store.workspaceSaving}
        saveError={store.workspaceError}
        onDismissSaveError={store.clearWorkspaceError}
        onSelectModel={store.setSelectedModel}
        onSelectProject={handleOpenProject}
        onNavigate={navigate}
        onCreateFile={store.createFile}
        onCreateFolder={store.createFolder}
        onRenameFolder={store.renameFolder}
        onDeleteFolder={store.deleteFolder}
        onRenameFile={store.renameFile}
        onDeleteFile={store.deleteFile}
        onUpdateFile={(projectId, path, content) => store.updateProjectFile(projectId, path, content)}
        onSaveFile={store.saveSingleFile}
        onSaveProject={store.markProjectSaved}
        onUpdateProject={handleUpdateProject}
        onDeleteProject={handleDeleteProject}
        onSaveProjectSettings={store.updateProjectSettings}
        onAppendMessage={store.appendProjectMessage}
        onUpdateMessage={store.updateProjectMessage}
        onReconcileAiTurn={store.reconcileProjectAiTurn}
        onReconcileAbortedTurn={store.reconcileAbortedAiTurn}
        onCancelAbortedReconciliation={store.cancelAbortedTurnReconciliation}
        onRemoveMessagesFrom={store.removeMessagesFrom}
        onClearMessages={store.clearProjectMessages}
        onApplyChanges={store.applyPendingChanges}
        onRejectChanges={store.rejectPendingChanges}
        onSaveSnapshot={store.saveVersionSnapshot}
        onRestoreVersion={store.restoreProjectVersion}
        onAddDeployment={store.addDeployment}
        onLinkProjectToRepo={store.linkProjectToRepo}
        onMarkProjectGitSynced={store.markProjectGitSynced}
      />
    );
  }

  const breadcrumbMap: Record<string, string> = {
    dashboard: 'Overview',
    projects: 'My Projects',
    templates: 'Templates',
    database: 'Database',
    github: 'GitHub',
    integrations: 'Integrations',
    deployments: 'Deployments',
    pricing: 'Pricing & Plans',
    billing: 'Billing & Usage',
    admin: 'Admin Governance',
    settings: 'Settings',
  };

  return (
    <>
      <DashboardLayout
        route={route}
        user={store.user}
        isAdmin={Boolean(serverUser.isAdmin)}
        projects={store.projects}
        activeProjectId={sidebarActiveProject?.id ?? ''}
        breadcrumb={breadcrumbMap[route.name] ?? 'Overview'}
        onSelectProject={store.setActiveProject}
        onNavigate={navigate}
        onOpenCreateProject={() => setCreateModalOpen(true)}
        onSignOut={() => {
          void signOutClient().finally(() => {
            store.signOut();
            setServerUser(null);
            navigate({ name: 'landing' });
          });
        }}
      >
        {workspaceNotice && (
          <div
            role={workspaceNotice.type === 'error' ? 'alert' : 'status'}
            className={`max-w-7xl mx-auto mb-5 p-3.5 rounded-xl text-xs flex items-center justify-between gap-3 ${
              workspaceNotice.type === 'success'
                ? 'bg-[#121D34]/90 border border-[#42B9FF]/35 text-[#DFF4FF]'
                : 'bg-[#211638]/90 border border-[#8257FF]/45 text-[#DDD6FE]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {workspaceNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#42B9FF] shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 text-[#C4B5FD] shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{workspaceNotice.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {workspaceNotice.isQuotaError && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceNotice(null);
                    navigate({ name: 'pricing' });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#080817] border border-[#8257FF]/45 text-white hover:bg-[#8257FF]/20 transition-colors"
                >
                  Upgrade Plan
                </button>
              )}
              <button
                type="button"
                onClick={() => setWorkspaceNotice(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg text-[#A99FD1] hover:text-white hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {route.name === 'dashboard' && (
          <DashboardOverviewPage
            user={store.user}
            projects={store.projects}
            projectsLoading={store.projectsLoading}
            projectsError={store.projectsError}
            onRetryLoad={() => void store.refreshWorkspace()}
            deployments={store.deployments}
            models={store.aiModels}
            selectedModel={store.selectedModel}
            onSelectModel={store.setSelectedModel}
            onOpenProject={handleOpenProject}
            onCreateProject={() => setCreateModalOpen(true)}
            onViewAllProjects={() => navigate({ name: 'projects' })}
            onCreateWithPrompt={handleCreateWithPrompt}
            onDuplicateProject={handleDuplicateProject}
            onUpdateProject={handleUpdateProject}
            onDeleteProject={handleDeleteProject}
            localImportCandidates={store.localImportCandidates}
            isImportingLocal={store.isImportingLocal}
            importLocalResult={store.importLocalResult}
            localImportDismissed={store.localImportDismissed}
            onImportLocalProjects={store.importLocalProjectsToAccount}
            onDismissLocalImport={store.dismissLocalImportBanner}
            onNavigate={navigate}
          />
        )}

        {route.name === 'projects' && (
          <ProjectsPage
            projects={store.projects}
            projectsLoading={store.projectsLoading}
            projectsError={store.projectsError}
            onRetryLoad={() => void store.refreshWorkspace()}
            onOpenProject={handleOpenProject}
            onCreateProject={() => setCreateModalOpen(true)}
            onNavigateToGitHub={() => navigate({ name: 'github' })}
            onNavigateToDatabase={() => navigate({ name: 'database' })}
            onNavigateToDeployments={() => navigate({ name: 'deployments' })}
            onDuplicateProject={handleDuplicateProject}
            onUpdateProject={handleUpdateProject}
            onDeleteProject={handleDeleteProject}
            localImportCandidates={store.localImportCandidates}
            isImportingLocal={store.isImportingLocal}
            importLocalResult={store.importLocalResult}
            localImportDismissed={store.localImportDismissed}
            onImportLocalProjects={store.importLocalProjectsToAccount}
            onDismissLocalImport={store.dismissLocalImportBanner}
          />
        )}

        {route.name === 'templates' && (
          <TemplatesPage onUseTemplate={(tpl) => void handleUseTemplate(tpl)} />
        )}

        {route.name === 'database' && (
          <DatabasePage
            projects={store.projects}
            projectDatabases={store.projectDatabases}
            activeDatabaseId={store.activeDatabaseId}
            authProviders={store.authProviders}
            passwordPolicy={store.passwordPolicy}
            dbUsers={store.dbUsers}
            storageBuckets={store.storageBuckets}
            onSelectDatabase={store.setActiveDatabaseId}
            onCreateDatabase={store.createProjectDatabase}
            onUpdateDatabase={store.updateDatabaseInstance}
            onToggleProvider={store.toggleAuthProvider}
            onUpdateProviderConfig={store.updateAuthProviderConfig}
            onUpdatePasswordPolicy={store.updatePasswordPolicy}
          />
        )}

        {route.name === 'github' && (
          <GitHubPage
            connected={store.githubConnected}
            repos={store.githubRepos}
            projects={store.projects}
            onSetConnected={store.setGithubConnected}
            onUpdateRepo={store.updateRepo}
            onLinkProjectToRepo={store.linkProjectToRepo}
            onMarkProjectGitSynced={store.markProjectGitSynced}
            onApplyPulledFiles={store.applyPulledFilesToProject}
          />
        )}

        {route.name === 'integrations' && (
          <IntegrationsPage
            onNavigate={navigate}
            onSetGithubConnected={store.setGithubConnected}
          />
        )}

        {route.name === 'deployments' && (
          <DeploymentsPage
            projects={store.projects}
            deployments={store.deployments}
            envVars={store.envVars}
            domains={store.domains}
            initialTab={route.initialTab}
            onAddDeployment={store.addDeployment}
            onAddEnvVar={store.addEnvVar}
            onDeleteEnvVar={store.deleteEnvVar}
            onAddDomain={store.addDomain}
          />
        )}

        {route.name === 'pricing' && (
          <PricingPage
            isAuthenticated={Boolean(serverUser)}
            onNavigate={navigate}
            onPlanUpdated={handlePlanUpdated}
          />
        )}

        {route.name === 'billing' && (
          <BillingDashboardPage onNavigate={navigate} onPlanUpdated={handlePlanUpdated} />
        )}

        {route.name === 'admin' &&
          (serverUser.isAdmin ? (
            <AdminDashboardPage
              currentUserEmail={serverUser.email}
              onNavigate={navigate}
            />
          ) : (
            <div className="max-w-xl mx-auto my-12 p-8 rounded-2xl pf-panel border border-[#8257FF]/30 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#8257FF]/15 border border-[#8257FF]/35 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6 text-[#C4B5FD]" aria-hidden="true" />
              </div>
              <h2 className="font-display text-xl font-semibold text-white">
                Administrator Access Required
              </h2>
              <p className="text-xs text-[#A99FD1] leading-relaxed">
                Your verified account ({serverUser.email}) does not have administrator privileges.
              </p>
              <button
                type="button"
                onClick={() => navigate({ name: 'dashboard' })}
                className="px-4 py-2 text-xs font-medium rounded-xl bg-[#0B0B1B] border border-white/[0.12] text-white hover:border-[#8257FF]/50 transition-colors"
              >
                Return to Dashboard
              </button>
            </div>
          ))}

        {route.name === 'settings' && (
          <SettingsPage
            user={store.user}
            models={store.aiModels}
            cloudProviders={store.cloudProviders}
            selectedModel={store.selectedModel}
            globalSettings={store.globalSettings}
            isAuthenticated={Boolean(serverUser)}
            profileSaving={store.profileSaving}
            localImportCandidates={store.localImportCandidates}
            isImportingLocal={store.isImportingLocal}
            importLocalResult={store.importLocalResult}
            onImportLocalProjects={store.importLocalProjectsToAccount}
            onUpdateUser={store.updateUser}
            onSaveProfileAndPreferences={store.saveProfileAndPreferences}
            onSelectModel={store.setSelectedModel}
            onResetWorkspace={store.resetDemoWorkspace}
            onOpenIntegrations={() => navigate({ name: 'integrations' })}
          />
        )}
      </DashboardLayout>

      <CreateProjectModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreate={handleCreateProject}
        onUpgradePlan={() => navigate({ name: 'pricing' })}
      />
    </>
  );
}
