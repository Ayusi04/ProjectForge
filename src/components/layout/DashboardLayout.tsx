import { useState, useRef, type ReactNode, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  CreditCard,
  Database,
  FolderGit2,
  FolderKanban,
  Globe,
  HelpCircle,
  Key,
  Keyboard,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  MonitorPlay,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Rocket,
  Settings,
  ShieldCheck,
  Sparkles,
  Tags,
  Terminal,
  X,
} from 'lucide-react';
import type { AppRoute, Project, UserProfile } from '../../types';
import { BrandMark } from '../ui/BrandMark';
import { FallbackImage } from '../ui/FallbackImage';
import { Modal } from '../ui/Modal';
import { AnimatedWaveBackground } from './AnimatedWaveBackground';

interface DashboardLayoutProps {
  route: AppRoute;
  user: UserProfile;
  isAdmin?: boolean;
  projects: Project[];
  activeProjectId: string;
  breadcrumb: string;
  onSelectProject: (projectId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenCreateProject: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

interface NavItemConfig {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  target?: AppRoute;
  onClick?: () => void;
  active: boolean;
}

interface NavGroupConfig {
  groupName: string;
  items: NavItemConfig[];
}

export function DashboardLayout({
  route,
  user,
  isAdmin = false,
  projects,
  activeProjectId,
  breadcrumb,
  onSelectProject,
  onNavigate,
  onOpenCreateProject,
  onSignOut,
  children,
}: DashboardLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem('pf_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [workspaceDropdownOpen, setWorkspaceDropdownOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];

  useEffect(() => {
    try {
      localStorage.setItem('pf_sidebar_collapsed', String(isCollapsed));
    } catch {
      // ignore
    }
  }, [isCollapsed]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (workspaceRef.current && !workspaceRef.current.contains(e.target as Node)) {
        setWorkspaceDropdownOpen(false);
      }
    }
    if (workspaceDropdownOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [workspaceDropdownOpen]);

  const navGroups: NavGroupConfig[] = [
    {
      groupName: 'WORKSPACE',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: LayoutDashboard,
          target: { name: 'dashboard' },
          active: route.name === 'dashboard',
        },
        {
          id: 'projects',
          label: 'My Projects',
          icon: FolderKanban,
          target: { name: 'projects' },
          active: route.name === 'projects',
        },
        {
          id: 'builder',
          label: 'AI Builder',
          icon: Sparkles,
          target: { name: 'builder', projectId: activeProjectId, focusPanel: 'ai' },
          active: route.name === 'builder' && (!route.focusPanel || route.focusPanel === 'ai'),
        },
        {
          id: 'templates',
          label: 'Templates',
          icon: LayoutTemplate,
          target: { name: 'templates' },
          active: route.name === 'templates',
        },
      ],
    },
    {
      groupName: 'DEVELOPMENT',
      items: [
        {
          id: 'code-editor',
          label: 'Code Editor',
          icon: Code2,
          target: { name: 'builder', projectId: activeProjectId, focusPanel: 'code' },
          active: route.name === 'builder' && route.focusPanel === 'code',
        },
        {
          id: 'live-preview',
          label: 'Live Preview',
          icon: MonitorPlay,
          target: { name: 'builder', projectId: activeProjectId, focusPanel: 'preview' },
          active: route.name === 'builder' && route.focusPanel === 'preview',
        },
        {
          id: 'terminal',
          label: 'Terminal',
          icon: Terminal,
          target: { name: 'builder', projectId: activeProjectId, focusPanel: 'terminal' },
          active: route.name === 'builder' && route.focusPanel === 'terminal',
        },
      ],
    },
    {
      groupName: 'INTEGRATIONS',
      items: [
        {
          id: 'database',
          label: 'Database',
          icon: Database,
          target: { name: 'database' },
          active: route.name === 'database',
        },
        {
          id: 'api-manager',
          label: 'API Manager',
          icon: Plug,
          target: { name: 'integrations' },
          active: route.name === 'integrations',
        },
        {
          id: 'github',
          label: 'GitHub',
          icon: FolderGit2,
          target: { name: 'github' },
          active: route.name === 'github',
        },
      ],
    },
    {
      groupName: 'DEPLOYMENT',
      items: [
        {
          id: 'deployments',
          label: 'Deployments',
          icon: Rocket,
          target: { name: 'deployments', initialTab: 'history' },
          active:
            route.name === 'deployments' && (!route.initialTab || route.initialTab === 'history' || route.initialTab === 'logs'),
        },
        {
          id: 'domains',
          label: 'Domains',
          icon: Globe,
          target: { name: 'deployments', initialTab: 'domains' },
          active: route.name === 'deployments' && route.initialTab === 'domains',
        },
        {
          id: 'env-vars',
          label: 'Environment Variables',
          icon: Key,
          target: { name: 'deployments', initialTab: 'env' },
          active: route.name === 'deployments' && route.initialTab === 'env',
        },
      ],
    },
    {
      groupName: 'BOTTOM',
      items: [
        {
          id: 'billing',
          label: 'Usage & Billing',
          icon: CreditCard,
          target: { name: 'billing' },
          active: route.name === 'billing',
        },
        {
          id: 'pricing',
          label: 'Pricing Plans',
          icon: Tags,
          target: { name: 'pricing' },
          active: route.name === 'pricing',
        },
        ...(isAdmin
          ? [
              {
                id: 'admin',
                label: 'Admin Governance',
                icon: ShieldCheck,
                target: { name: 'admin' } as AppRoute,
                active: route.name === 'admin',
              },
            ]
          : []),
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
          target: { name: 'settings' },
          active: route.name === 'settings',
        },
        {
          id: 'help',
          label: 'Help & Support',
          icon: HelpCircle,
          onClick: () => {
            setHelpModalOpen(true);
            setMobileOpen(false);
          },
          active: helpModalOpen,
        },
      ],
    },
  ];

  const handleNavClick = (item: NavItemConfig) => {
    if (item.onClick) {
      item.onClick();
      return;
    }
    if (item.target) {
      onNavigate(item.target);
    }
    setMobileOpen(false);
  };

  const renderSidebar = (collapsed: boolean, isMobileDrawer = false) => (
    <motion.div
      animate={{ width: collapsed && !isMobileDrawer ? 80 : 272 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      className="flex flex-col h-full bg-[#17102B]/92 backdrop-blur-xl border-r border-[#8257FF]/20 select-none relative z-20 overflow-hidden"
    >
      {/* Top Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#8257FF]/15 shrink-0">
        <BrandMark
          compact={collapsed && !isMobileDrawer}
          onClick={() => {
            onNavigate({ name: 'landing' });
            setMobileOpen(false);
          }}
        />

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[#B6A8D9] hover:text-[#42B9FF] hover:bg-[#8257FF]/15 transition-colors hidden lg:flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Workspace Selector */}
      <div className="px-3 pt-3 pb-1 relative shrink-0" ref={workspaceRef}>
        {(!collapsed || isMobileDrawer) ? (
          <button
            type="button"
            onClick={() => setWorkspaceDropdownOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#211638]/90 border border-[#8257FF]/25 hover:border-[#42B9FF]/45 transition-all text-left group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8257FF]/30 to-[#42B9FF]/30 border border-[#8257FF]/40 flex items-center justify-center shrink-0">
                <Layers className="w-3.5 h-3.5 text-[#42B9FF]" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#B6A8D9]">
                  Workspace
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {activeProject?.name ?? 'Select Project'}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#B6A8D9] transition-transform duration-200 shrink-0 ${
                workspaceDropdownOpen ? 'rotate-180 text-[#42B9FF]' : ''
              }`}
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            title={`Active Workspace: ${activeProject?.name ?? 'None'}`}
            className="w-full flex items-center justify-center p-2 rounded-xl bg-[#211638]/90 border border-[#8257FF]/25 hover:border-[#42B9FF]/45 transition-all"
          >
            <Layers className="w-4 h-4 text-[#42B9FF]" />
          </button>
        )}

        <AnimatePresence>
          {workspaceDropdownOpen && (!collapsed || isMobileDrawer) && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.15 }}
              className="absolute left-3 right-3 top-16 rounded-xl bg-[#211638]/98 backdrop-blur-xl border border-[#8257FF]/35 shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto"
            >
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#B6A8D9]">
                Switch Project Workspace
              </div>
              {projects.map((proj) => {
                const isSelected = proj.id === activeProjectId;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => {
                      onSelectProject(proj.id);
                      setWorkspaceDropdownOpen(false);
                      if (route.name === 'builder') {
                        onNavigate({ name: 'builder', projectId: proj.id, focusPanel: route.focusPanel });
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors text-left ${
                      isSelected
                        ? 'bg-[#8257FF]/25 text-white font-semibold'
                        : 'text-[#DCD4F5] hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{proj.name}</div>
                      <div className="text-[10px] text-[#B6A8D9] truncate">{proj.framework}</div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />}
                  </button>
                );
              })}
              <div className="border-t border-white/[0.08] mt-1 pt-1 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceDropdownOpen(false);
                    onOpenCreateProject();
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-[#42B9FF] hover:bg-[#42B9FF]/10 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Project Workspace</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navigation Groups */}
      <nav
        className="flex-1 px-3 py-3 space-y-5 overflow-y-auto"
        aria-label="Workspace navigation"
      >
        {navGroups.map((group) => (
          <div key={group.groupName} className="space-y-1">
            {(!collapsed || isMobileDrawer) && (
              <div className="px-3 pb-1 text-[10px] font-bold tracking-[0.16em] text-[#B6A8D9]/80 uppercase">
                {group.groupName === 'BOTTOM' ? 'ACCOUNT & SUPPORT' : group.groupName}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={`${group.groupName}-${item.id}`}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  title={collapsed && !isMobileDrawer ? item.label : undefined}
                  className={`w-full relative flex items-center gap-3 py-2 text-xs font-medium rounded-xl transition-colors duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF] group ${
                    collapsed && !isMobileDrawer ? 'px-0 justify-center' : 'px-3'
                  } ${item.active ? 'text-white font-semibold' : 'text-[#B6A8D9] hover:text-white'}`}
                >
                  {item.active && (
                    <motion.span
                      layoutId={isMobileDrawer ? 'pf-sidebar-active-mobile' : 'pf-sidebar-active'}
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#8257FF]/28 via-[#6366F1]/18 to-[#42B9FF]/12 border border-[#8257FF]/45 shadow-[0_0_20px_rgba(130,87,255,0.22)]"
                      aria-hidden="true"
                    />
                  )}

                  {!item.active && (
                    <span
                      className="absolute inset-0 rounded-xl bg-white/[0.05] opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-hidden="true"
                    />
                  )}

                  <Icon
                    className={`relative z-10 w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      item.active
                        ? 'text-[#42B9FF] drop-shadow-[0_0_8px_rgba(66,185,255,0.65)]'
                        : 'text-[#B6A8D9] group-hover:text-white'
                    }`}
                    aria-hidden="true"
                  />

                  {(!collapsed || isMobileDrawer) && (
                    <span className="relative z-10 truncate">{item.label}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* AI Cloud Tier Card */}
      {(!collapsed || isMobileDrawer) && (
        <div className="mx-3 mb-3 p-3.5 rounded-2xl bg-gradient-to-br from-[#8257FF]/20 via-[#211638] to-[#42B9FF]/12 border border-[#8257FF]/30 shadow-lg relative overflow-hidden shrink-0">
          <div className="absolute -top-6 -right-6 w-20 h-20 bg-[#42B9FF]/15 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center gap-2 relative z-10">
            <Sparkles className="w-3.5 h-3.5 text-[#42B9FF]" />
            <span className="text-xs font-semibold text-white">{user.plan} Cloud Tier</span>
          </div>
          <p className="text-[11px] text-[#B6A8D9] mt-1 leading-relaxed relative z-10">
            AI generation, live sandboxes &amp; Postgres runtime enabled.
          </p>
          <button
            type="button"
            onClick={() => {
              onNavigate({ name: 'pricing' });
              setMobileOpen(false);
            }}
            className="mt-2.5 w-full py-1.5 text-[11px] font-semibold text-center rounded-lg bg-[#8257FF]/22 border border-[#8257FF]/45 text-white hover:bg-[#8257FF]/35 transition-all"
          >
            Upgrade Workspace
          </button>
        </div>
      )}

      {/* User profile menu */}
      <div className="p-3 border-t border-[#8257FF]/15 bg-[#120C24] relative shrink-0">
        <button
          type="button"
          onClick={() => setProfileMenuOpen((prev) => !prev)}
          aria-expanded={profileMenuOpen}
          aria-label="User account menu"
          className={`w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.05] transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF] ${
            collapsed && !isMobileDrawer ? 'justify-center px-0' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <FallbackImage
                src={user.avatarUrl}
                alt={user.name}
                className="w-8 h-8 rounded-lg object-cover border border-[#8257FF]/40"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#42B9FF] border-2 border-[#120C24] shadow-[0_0_8px_#42B9FF]" />
            </div>
            {(!collapsed || isMobileDrawer) && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{user.name}</div>
                <div className="text-[11px] text-[#B6A8D9] truncate">{user.plan} Plan</div>
              </div>
            )}
          </div>
          {(!collapsed || isMobileDrawer) && (
            <ChevronDown className="w-3.5 h-3.5 text-[#B6A8D9] shrink-0" aria-hidden="true" />
          )}
        </button>

        <AnimatePresence>
          {profileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              className={`absolute bottom-16 rounded-xl bg-[#211638]/98 backdrop-blur-xl border border-[#8257FF]/35 shadow-2xl py-1.5 z-40 ${
                collapsed && !isMobileDrawer ? 'left-16 w-52' : 'left-3 right-3'
              }`}
            >
              <div className="px-3.5 py-2 border-b border-white/[0.08]">
                <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                <p className="text-[11px] text-[#B6A8D9] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onNavigate({ name: 'billing' });
                  setMobileOpen(false);
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-[#DCD4F5] hover:bg-white/[0.06] hover:text-white transition-colors"
              >
                <CreditCard className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
                <span>Usage &amp; Billing</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onNavigate({ name: 'settings' });
                  setMobileOpen(false);
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-[#DCD4F5] hover:bg-white/[0.06] hover:text-white transition-colors"
              >
                <Settings className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                <span>Workspace Settings</span>
              </button>
              <div className="my-1 border-t border-white/[0.08]" />
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-[#B6A8D9] hover:text-white hover:bg-[#8257FF]/15 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-[#B6A8D9]" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );

  return (
    <div className="min-h-screen bg-[#080817] text-white flex relative overflow-x-hidden">
      <AnimatedWaveBackground />

      {/* Desktop Collapsible Sidebar */}
      <aside className="hidden lg:block shrink-0 relative z-20">
        {renderSidebar(isCollapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div
              className="fixed inset-0 bg-[#080817]/85 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 h-full"
            >
              {renderSidebar(false, true)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <header className="h-16 px-6 border-b border-[#8257FF]/15 bg-[#080817]/80 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#B6A8D9] hover:text-white hover:bg-white/[0.06]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs md:text-sm min-w-0">
              <span className="text-[#B6A8D9] whitespace-nowrap">ProjectForge</span>
              <span className="text-[#8257FF]/60" aria-hidden="true">/</span>
              <span className="font-semibold text-white truncate">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setHelpModalOpen(true)}
              title="Help & Shortcuts"
              className="p-2 rounded-xl border border-[#8257FF]/20 bg-[#211638]/75 text-[#B6A8D9] hover:text-white hover:border-[#42B9FF]/45 transition-colors hidden sm:inline-flex"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create New Project</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${route.name}-${route.name === 'deployments' ? route.initialTab ?? 'history' : ''}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Help & Support Modal */}
      <Modal
        open={helpModalOpen}
        onClose={() => setHelpModalOpen(false)}
        title="Help & Support"
        subtitle="Workspace shortcuts, architecture documentation, and quick actions."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-5">
          <div className="rounded-xl bg-[#080817] border border-[#8257FF]/20 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Keyboard className="w-4 h-4 text-[#42B9FF]" />
              <span>IDE Keyboard Shortcuts</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#211638]/80 border border-[#8257FF]/15">
                <span className="text-[#DCD4F5]">Save current file</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#42B9FF]">
                  Cmd / Ctrl + S
                </kbd>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#211638]/80 border border-[#8257FF]/15">
                <span className="text-[#DCD4F5]">Send AI Builder prompt</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#8257FF]">
                  Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#211638]/80 border border-[#8257FF]/15">
                <span className="text-[#DCD4F5]">Newline in prompt</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#B6A8D9]">
                  Shift + Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#211638]/80 border border-[#8257FF]/15">
                <span className="text-[#DCD4F5]">Close dialogs</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#B6A8D9]">
                  Esc
                </kbd>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setHelpModalOpen(false);
                onNavigate({ name: 'templates' });
              }}
              className="p-4 rounded-xl bg-[#080817] border border-[#8257FF]/20 hover:border-[#8257FF]/50 text-left transition-all group"
            >
              <BookOpen className="w-4 h-4 text-[#8257FF] mb-2" />
              <div className="text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors">
                Explore Starter Templates
              </div>
              <p className="text-[11px] text-[#B6A8D9] mt-1">
                Launch pre-configured full-stack apps with schemas and live previews.
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setHelpModalOpen(false);
                onNavigate({ name: 'integrations' });
              }}
              className="p-4 rounded-xl bg-[#080817] border border-[#8257FF]/20 hover:border-[#42B9FF]/50 text-left transition-all group"
            >
              <Plug className="w-4 h-4 text-[#42B9FF] mb-2" />
              <div className="text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors">
                Configure API &amp; Cloud Providers
              </div>
              <p className="text-[11px] text-[#B6A8D9] mt-1">
                Verify Gemini, OpenAI, Anthropic, GitHub OAuth, Supabase, and E2B keys.
              </p>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
