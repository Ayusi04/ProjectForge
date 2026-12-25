import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { CreateProjectModal, type CreateProjectModalResult } from './components/ui/CreateProjectModal';
import { DashboardLayout, type BreadcrumbItem } from './components/layout/DashboardLayout';
import { useNavigation } from './hooks/useNavigation';
import { useProjectStore } from './hooks/useProjectStore';
import { getSupabaseBrowserClient } from './lib/supabaseClient';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { BillingDashboardPage } from './pages/BillingDashboardPage';
import { BuilderWorkspacePage, type StudioViewMode } from './pages/BuilderWorkspacePage';
import { DashboardOverviewPage } from './pages/DashboardOverviewPage';
import { DatabasePage } from './pages/DatabasePage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { GitHubPage } from './pages/GitHubPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { LandingPage } from './pages/LandingPage';
import { PricingPage } from './pages/PricingPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudioLaunchPage } from './pages/StudioLaunchPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { StudioRightAIPanel } from './components/workspace/StudioRightAIPanel';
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
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('pf_right_ai_open');
      if (saved === 'true' || saved === 'false') return saved === 'true';
    } catch {
      // ignore
    }
    return typeof window !== 'undefined' ? window.innerWidth >= 1280 : false;
  });

  const handleToggleRightPanel = useCallback(() => {
    setRightPanelOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pf_right_ai_open', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const sidebarActiveProject =
    store.projects.find((p) => p.id === store.activeProjectId) ?? store.projects[0] ?? null;

  const isStudioRoute =
    route.name === 'builder' ||
    route.name === 'ai-builder' ||
    route.name === 'code-editor' ||
    route.name === 'live-preview';

  const studioRequestedProjectId = isStudioRoute ? (route.projectId ?? '') : '';
  const builderProject =
    isStudioRoute && studioRequestedProjectId
      ? (store.projects.find((p) => p.id === studioRequestedProjectId) ?? null)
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

  // Hydrate fresh project data from Supabase whenever entering or refreshing any studio route
  useEffect(() => {
    if (!serverUser || !isStudioRoute) return;
    if (!studioRequestedProjectId) return;
    void store.openProject(studioRequestedProjectId);
  }, [serverUser, isStudioRoute, studioRequestedProjectId, store.openProject]);

  // Keep document title synchronized with the active page
  useEffect(() => {
    const titleMap: Record<string, string> = {
      landing: 'ProjectForge AI — 3D Space AI Development Studio',
      login: 'Sign In — ProjectForge AI',
      register: 'Create Account — ProjectForge AI',
      dashboard: 'Command Center — ProjectForge AI',
      projects: 'Projects — ProjectForge AI',
      'ai-builder': 'AI Studio — ProjectForge AI',
      'code-editor': 'Code Lab — ProjectForge AI',
      'live-preview': 'Preview Station — ProjectForge AI',
      builder: builderProject ? `${builderProject.name} IDE — ProjectForge AI` : 'Workspace IDE — ProjectForge AI',
      templates: 'Templates — ProjectForge AI',
      database: 'Database Core — ProjectForge AI',
      github: 'GitHub — ProjectForge AI',
      integrations: 'Connections — ProjectForge AI',
      deployments: 'Deployment Hub — ProjectForge AI',
      pricing: 'Plans & Tiers — ProjectForge AI',
      billing: 'Analytics — ProjectForge AI',
      admin: 'Admin Governance — ProjectForge AI',
      settings: 'Settings — ProjectForge AI',
    };
    document.title = titleMap[route.name] ?? 'ProjectForge AI';
  }, [route.name, builderProject]);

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

  const isHydratingTarget =
    isStudioRoute &&
    Boolean(studioRequestedProjectId) &&
    store.activeProjectLoading &&
    (!builderProject || !builderProject.hydrated);

  const hasReadyStudioProject =
    isStudioRoute &&
    Boolean(studioRequestedProjectId) &&
    !isHydratingTarget &&
    Boolean(builderProject) &&
    Boolean(builderProject?.hydrated);

  const studioViewMode: StudioViewMode =
    route.name === 'ai-builder'
      ? 'ai-builder'
      : route.name === 'code-editor'
        ? 'code-editor'
        : route.name === 'live-preview'
          ? 'live-preview'
          : 'workspace';

  const breadcrumbMap: Record<string, string> = {
    dashboard: 'Command Center',
    projects: 'Projects',
    'ai-builder': 'AI Studio',
    'code-editor': 'Code Lab',
    'live-preview': 'Preview Station',
    builder: 'Full IDE',
    templates: 'Templates',
    database: 'Database Core',
    github: 'GitHub',
    integrations: 'Connections',
    deployments: 'Deployment Hub',
    pricing: 'Plans & Tiers',
    billing: 'Analytics',
    admin: 'Admin Governance',
    settings: 'Settings',
  };

  const breadcrumbs: BreadcrumbItem[] | undefined = (() => {
    if (isStudioRoute && builderProject) {
      const sectionLabel = breadcrumbMap[route.name] ?? 'Workspace';
      return [
        {
          label: sectionLabel,
          onClick:
            route.name === 'ai-builder'
              ? () => navigate({ name: 'ai-builder' })
              : () => navigate({ name: 'projects' }),
        },
        { label: builderProject.name },
      ];
    }
    if (route.name === 'deployments' && route.initialTab && route.initialTab !== 'history') {
      const tabLabels: Record<string, string> = {
        domains: 'Domains',
        env: 'Environment Variables',
        logs: 'Build Logs',
      };
      return [
        {
          label: 'Deployment Hub',
          onClick: () => navigate({ name: 'deployments', initialTab: 'history' }),
        },
        { label: tabLabels[route.initialTab] ?? route.initialTab },
      ];
    }
    return undefined;
  })();

  const activeDockProject = builderProject ?? sidebarActiveProject;
  // Avoid duplicating the AI chat column when AI Studio or Full 3-Panel IDE is already showing it
  const rightPanelAvailable = !(
    hasReadyStudioProject &&
    (route.name === 'ai-builder' || route.name === 'builder')
  );

  const topBarSaveStatus: 'saved' | 'unsaved' | 'saving' | 'idle' = (() => {
    if (!hasReadyStudioProject || !builderProject) return 'idle';
    if (store.workspaceSaving) return 'saving';
    if (builderProject.files.some((f) => f.modified)) return 'unsaved';
    return 'saved';
  })();

  const rightPanelNode = (
    <StudioRightAIPanel
      project={activeDockProject}
      projectLoading={store.activeProjectLoading}
      projects={store.projects}
      models={store.aiModels}
      selectedModel={store.selectedModel}
      onSelectModel={store.setSelectedModel}
      onSelectProject={(projectId) => {
        store.setActiveProject(projectId);
        void store.openProject(projectId);
      }}
      onHydrateProject={(projectId) => {
        void store.openProject(projectId);
      }}
      onCreateProject={() => setCreateModalOpen(true)}
      onNavigate={navigate}
      onCollapse={handleToggleRightPanel}
      onAppendMessage={store.appendProjectMessage}
      onUpdateMessage={store.updateProjectMessage}
      onReconcileAiTurn={store.reconcileProjectAiTurn}
      onReconcileAbortedTurn={store.reconcileAbortedAiTurn}
      onCancelAbortedReconciliation={store.cancelAbortedTurnReconciliation}
      onRemoveMessagesFrom={store.removeMessagesFrom}
      onClearMessages={store.clearProjectMessages}
      onApplyChanges={store.applyPendingChanges}
      onRejectChanges={store.rejectPendingChanges}
    />
  );

  return (
    <>
      <DashboardLayout
        route={route}
        user={store.user}
        isAdmin={Boolean(serverUser.isAdmin)}
        projects={store.projects}
        activeProjectId={activeDockProject?.id ?? ''}
        breadcrumb={breadcrumbMap[route.name] ?? 'Command Center'}
        breadcrumbs={breadcrumbs}
        fullBleed={hasReadyStudioProject}
        saveStatus={topBarSaveStatus}
        rightPanelOpen={rightPanelOpen}
        rightPanelAvailable={rightPanelAvailable}
        onToggleRightPanel={handleToggleRightPanel}
        rightPanel={rightPanelNode}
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
            className={`${
              hasReadyStudioProject
                ? 'px-4 py-2.5 border-b text-xs flex items-center justify-between gap-3 shrink-0'
                : 'max-w-7xl mx-auto mb-5 p-3.5 rounded-xl text-xs flex items-center justify-between gap-3 border'
            } ${
              workspaceNotice.type === 'success'
                ? 'bg-[#121D34]/95 border-[#42B9FF]/35 text-[#DFF4FF]'
                : 'bg-[#211638]/95 border-[#8257FF]/45 text-[#DDD6FE]'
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
                  className="px-2.5 py-1 rounded-lg bg-[#040714] border border-[#8257FF]/45 text-white hover:bg-[#8257FF]/20 transition-colors"
                >
                  Upgrade Plan
                </button>
              )}
              <button
                type="button"
                onClick={() => setWorkspaceNotice(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg text-[#A9B5DC] hover:text-white hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {isStudioRoute &&
          (hasReadyStudioProject && builderProject ? (
            <BuilderWorkspacePage
              project={builderProject}
              projects={store.projects}
              models={store.aiModels}
              cloudProviders={store.cloudProviders}
              selectedModel={store.selectedModel}
              viewMode={studioViewMode}
              initialTerminalOpen={route.name === 'code-editor' ? Boolean(route.showTerminal) : false}
              focusPanel={route.name === 'builder' ? route.focusPanel : undefined}
              isSaving={store.workspaceSaving}
              saveError={store.workspaceError}
              onDismissSaveError={store.clearWorkspaceError}
              onSelectModel={store.setSelectedModel}
              onSelectProject={(projectId) => {
                store.setActiveProject(projectId);
              }}
              onCreateProject={() => setCreateModalOpen(true)}
              onCreateWithPrompt={handleCreateWithPrompt}
              onNavigate={navigate}
              onCreateFile={store.createFile}
              onCreateFolder={store.createFolder}
              onRenameFolder={store.renameFolder}
              onDeleteFolder={store.deleteFolder}
              onRenameFile={store.renameFile}
              onDeleteFile={store.deleteFile}
              onUpdateFile={(projectId, path, content) =>
                store.updateProjectFile(projectId, path, content)
              }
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
          ) : (
            <StudioLaunchPage
              mode={studioViewMode === 'workspace' ? 'builder' : studioViewMode}
              projects={store.projects}
              models={store.aiModels}
              selectedModel={store.selectedModel}
              loading={
                isHydratingTarget ||
                (Boolean(studioRequestedProjectId) &&
                  store.projectsLoading &&
                  !store.activeProjectError)
              }
              error={studioRequestedProjectId ? store.activeProjectError : null}
              errorCode={studioRequestedProjectId ? store.activeProjectErrorCode : null}
              requestedProjectId={studioRequestedProjectId || undefined}
              onRetry={
                studioRequestedProjectId
                  ? () => void store.openProject(studioRequestedProjectId)
                  : undefined
              }
              onSelectModel={store.setSelectedModel}
              onCreateProject={() => setCreateModalOpen(true)}
              onCreateWithPrompt={handleCreateWithPrompt}
              onNavigate={navigate}
            />
          ))}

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
