import { useCallback, useEffect, useState } from 'react';
import { CreateProjectModal } from './components/ui/CreateProjectModal';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { useNavigation } from './hooks/useNavigation';
import { useProjectStore } from './hooks/useProjectStore';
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
import {
  checkProjectCreationAllowed,
  fetchAuthSession,
  logoutServerAuthSession,
  syncServerAuthSession,
  syncWorkspaceMetrics,
} from './services/billingService';
import type { ProjectFramework, ServerSessionUser } from './types';

export default function App() {
  const { route, navigate } = useNavigation();
  const store = useProjectStore();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [serverUser, setServerUser] = useState<ServerSessionUser | null>(null);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const activeProject =
    store.projects.find(
      (p) => p.id === (route.name === 'builder' ? route.projectId : store.activeProjectId)
    ) ?? store.projects[0];

  // Hydrate or synchronize signed server session for RBAC & billing metering
  useEffect(() => {
    let active = true;
    fetchAuthSession().then((res) => {
      if (!active) return;
      if (res.ok && res.data?.authenticated && res.data.user) {
        setServerUser(res.data.user);
      } else if (store.isAuthenticated && store.user.email) {
        syncServerAuthSession(store.user.email, store.user.name).then((syncRes) => {
          if (active && syncRes.ok && syncRes.data?.user) {
            setServerUser(syncRes.data.user);
          }
        });
      }
    });
    return () => {
      active = false;
    };
  }, [store.isAuthenticated, store.user.email, store.user.name]);

  // Keep server-side project count and workspace storage metrics synchronized
  useEffect(() => {
    const totalBytes = store.projects.reduce(
      (sum, proj) => sum + proj.files.reduce((fSum, f) => fSum + (f.content?.length ?? 0), 0),
      0
    );
    const storageMb = Number((totalBytes / (1024 * 1024)).toFixed(3));
    void syncWorkspaceMetrics({
      projectCount: store.projects.length,
      storageMb,
    });
  }, [store.projects]);

  const handlePlanUpdated = useCallback(
    (planName: string) => {
      const normalized =
        planName.toLowerCase() === 'enterprise'
          ? 'Team'
          : planName.toLowerCase() === 'pro'
            ? 'Pro'
            : 'Starter';
      if (store.user.plan !== normalized) {
        store.updateUser({ plan: normalized });
      }
    },
    [store]
  );

  const handleOpenProject = (projectId: string) => {
    store.setActiveProject(projectId);
    navigate({ name: 'builder', projectId });
  };

  const handleCreateProject = async (input: {
    name: string;
    description: string;
    framework: ProjectFramework;
  }): Promise<string | void> => {
    const check = await checkProjectCreationAllowed(store.projects.length);
    if (!check.ok) {
      return check.error || 'Project quota exceeded for your current plan.';
    }
    const created = store.createProject(input);
    navigate({ name: 'builder', projectId: created.id });
  };

  const handleCreateWithPrompt = async (
    promptText: string,
    framework: ProjectFramework = 'React + Vite'
  ) => {
    setTemplateNotice(null);
    const check = await checkProjectCreationAllowed(store.projects.length);
    if (!check.ok) {
      setTemplateNotice(check.error || 'Project quota exceeded for your current plan.');
      return;
    }
    const words = promptText.trim().split(/\s+/).slice(0, 4).join(' ');
    const name = words.length > 0 ? words : 'New AI Project';
    const created = store.createProject({
      name,
      description: promptText,
      framework,
    });
    store.appendProjectMessage(created.id, {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      content: promptText,
      timestamp: 'Just now',
    });
    navigate({ name: 'builder', projectId: created.id });
  };

  const handleUseTemplate = async (template: {
    name: string;
    description: string;
    framework: ProjectFramework;
    previewVariant: 'ledger' | 'commerce' | 'telemetry';
  }) => {
    setTemplateNotice(null);
    const check = await checkProjectCreationAllowed(store.projects.length);
    if (!check.ok) {
      setTemplateNotice(check.error || 'Project quota exceeded. Upgrade your plan to create more projects.');
      return;
    }
    const created = store.createProject({
      name: template.name,
      description: template.description,
      framework: template.framework,
      previewVariant: template.previewVariant,
    });
    navigate({ name: 'builder', projectId: created.id });
  };

  const handleDuplicateProject = async (projectId: string) => {
    const source = store.projects.find((p) => p.id === projectId);
    if (!source) return;
    setTemplateNotice(null);
    const check = await checkProjectCreationAllowed(store.projects.length);
    if (!check.ok) {
      setTemplateNotice(check.error || 'Project quota exceeded for your current plan.');
      return;
    }
    const duplicated = store.createProject({
      name: `${source.name} Copy`,
      description: source.description,
      framework: source.framework,
      previewVariant: source.previewVariant,
    });
    navigate({ name: 'builder', projectId: duplicated.id });
  };

  if (route.name === 'landing') {
    return (
      <LandingPage
        isAuthenticated={store.isAuthenticated}
        onGetStarted={() =>
          navigate(store.isAuthenticated ? { name: 'dashboard' } : { name: 'register' })
        }
        onLogin={() => navigate({ name: 'login' })}
        onOpenDemoBuilder={() => {
          store.signIn();
          void syncServerAuthSession(store.user.email, store.user.name).then((res) => {
            if (res.ok && res.data?.user) setServerUser(res.data.user);
          });
          navigate({ name: 'builder', projectId: activeProject.id });
        }}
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
        onAuthenticate={(name, email) => {
          store.signIn(name, email);
          const resolvedEmail = email?.trim() || store.user.email;
          const resolvedName = name?.trim() || store.user.name;
          void syncServerAuthSession(resolvedEmail, resolvedName).then((res) => {
            if (res.ok && res.data?.user) setServerUser(res.data.user);
          });
          navigate({ name: 'dashboard' });
        }}
      />
    );
  }

  if (route.name === 'builder') {
    return (
      <BuilderWorkspacePage
        project={activeProject}
        projects={store.projects}
        models={store.aiModels}
        cloudProviders={store.cloudProviders}
        selectedModel={store.selectedModel}
        focusPanel={route.focusPanel}
        onSelectModel={store.setSelectedModel}
        onSelectProject={store.setActiveProject}
        onNavigate={navigate}
        onCreateFile={store.createFile}
        onCreateFolder={store.createFolder}
        onRenameFile={store.renameFile}
        onDeleteFile={store.deleteFile}
        onUpdateFile={(projectId, path, content) => store.updateProjectFile(projectId, path, content)}
        onSaveFile={store.saveSingleFile}
        onSaveProject={store.markProjectSaved}
        onAppendMessage={store.appendProjectMessage}
        onUpdateMessage={store.updateProjectMessage}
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
        isAdmin={Boolean(serverUser?.isAdmin)}
        projects={store.projects}
        activeProjectId={activeProject.id}
        breadcrumb={breadcrumbMap[route.name] ?? 'Overview'}
        onSelectProject={store.setActiveProject}
        onNavigate={navigate}
        onOpenCreateProject={() => setCreateModalOpen(true)}
        onSignOut={() => {
          store.signOut();
          setServerUser(null);
          void logoutServerAuthSession();
          navigate({ name: 'landing' });
        }}
      >
        {templateNotice && route.name !== 'templates' && (
          <div className="max-w-7xl mx-auto mb-5 p-3.5 rounded-xl bg-[#211638]/90 border border-[#8257FF]/35 text-xs text-[#DDD6FE] flex items-center justify-between gap-2">
            <span>{templateNotice}</span>
            <button
              type="button"
              onClick={() => navigate({ name: 'pricing' })}
              className="px-2.5 py-1 rounded-lg bg-[#080817] border border-[#8257FF]/45 text-white shrink-0 hover:bg-[#8257FF]/20 transition-colors"
            >
              Upgrade Plan
            </button>
          </div>
        )}

        {route.name === 'dashboard' && (
          <DashboardOverviewPage
            user={store.user}
            projects={store.projects}
            deployments={store.deployments}
            models={store.aiModels}
            selectedModel={store.selectedModel}
            onSelectModel={store.setSelectedModel}
            onOpenProject={handleOpenProject}
            onCreateProject={() => setCreateModalOpen(true)}
            onViewAllProjects={() => navigate({ name: 'projects' })}
            onCreateWithPrompt={handleCreateWithPrompt}
            onDuplicateProject={(pid) => void handleDuplicateProject(pid)}
            onNavigate={navigate}
          />
        )}

        {route.name === 'projects' && (
          <ProjectsPage
            projects={store.projects}
            onOpenProject={handleOpenProject}
            onCreateProject={() => setCreateModalOpen(true)}
            onNavigateToGitHub={() => navigate({ name: 'github' })}
            onNavigateToDatabase={() => navigate({ name: 'database' })}
            onNavigateToDeployments={() => navigate({ name: 'deployments' })}
            onDuplicateProject={(pid) => void handleDuplicateProject(pid)}
          />
        )}

        {route.name === 'templates' && (
          <div className="space-y-4">
            {templateNotice && (
              <div className="max-w-6xl mx-auto p-3.5 rounded-xl bg-[#211638]/90 border border-[#8257FF]/35 text-xs text-[#DDD6FE] flex items-center justify-between gap-2">
                <span>{templateNotice}</span>
                <button
                  type="button"
                  onClick={() => navigate({ name: 'pricing' })}
                  className="px-2.5 py-1 rounded-lg bg-[#080817] border border-[#8257FF]/45 text-white shrink-0 hover:bg-[#8257FF]/20 transition-colors"
                >
                  Upgrade Plan
                </button>
              </div>
            )}
            <TemplatesPage onUseTemplate={(tpl) => void handleUseTemplate(tpl)} />
          </div>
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
          <PricingPage onNavigate={navigate} onPlanUpdated={handlePlanUpdated} />
        )}

        {route.name === 'billing' && (
          <BillingDashboardPage onNavigate={navigate} onPlanUpdated={handlePlanUpdated} />
        )}

        {route.name === 'admin' && (
          <AdminDashboardPage
            currentUserEmail={serverUser?.email || store.user.email}
            onNavigate={navigate}
          />
        )}

        {route.name === 'settings' && (
          <SettingsPage
            user={store.user}
            models={store.aiModels}
            cloudProviders={store.cloudProviders}
            selectedModel={store.selectedModel}
            onUpdateUser={store.updateUser}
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
