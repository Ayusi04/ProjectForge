import { useState, useRef, type ReactNode, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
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
  Pause,
  Play,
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
import { useSpaceMotion } from '../space/SpaceBackdrop';
import { AnimatedWaveBackground } from './AnimatedWaveBackground';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

interface DashboardLayoutProps {
  route: AppRoute;
  user: UserProfile;
  isAdmin?: boolean;
  projects: Project[];
  activeProjectId: string;
  breadcrumb: string;
  breadcrumbs?: BreadcrumbItem[];
  fullBleed?: boolean;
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
  breadcrumbs,
  fullBleed = false,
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
  const profileRef = useRef<HTMLDivElement>(null);
  const { paused: motionPaused, togglePaused: toggleSpaceMotion } = useSpaceMotion();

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
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    if (workspaceDropdownOpen || profileMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [workspaceDropdownOpen, profileMenuOpen]);

  const resolvedActiveProjectId = activeProject?.id ?? '';

  const navGroups: NavGroupConfig[] = [
    {
      groupName: 'Workspace',
      items: [
        {
          id: 'dashboard',
          label: 'Home',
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
          id: 'templates',
          label: 'Templates',
          icon: LayoutTemplate,
          target: { name: 'templates' },
          active: route.name === 'templates',
        },
      ],
    },
    {
      groupName: 'Studio',
      items: [
        {
          id: 'ai-builder',
          label: 'AI Builder',
          icon: Sparkles,
          target: {
            name: 'ai-builder',
            projectId: resolvedActiveProjectId || undefined,
          },
          active:
            route.name === 'ai-builder' ||
            (route.name === 'builder' && (!route.focusPanel || route.focusPanel === 'ai')),
        },
        {
          id: 'code-editor',
          label: 'Code Editor',
          icon: Code2,
          target: {
            name: 'code-editor',
            projectId: resolvedActiveProjectId || undefined,
          },
          active:
            (route.name === 'code-editor' && !route.showTerminal) ||
            (route.name === 'builder' && route.focusPanel === 'code'),
        },
        {
          id: 'live-preview',
          label: 'Live Preview',
          icon: MonitorPlay,
          target: {
            name: 'live-preview',
            projectId: resolvedActiveProjectId || undefined,
          },
          active:
            route.name === 'live-preview' ||
            (route.name === 'builder' && route.focusPanel === 'preview'),
        },
        {
          id: 'terminal',
          label: 'Terminal',
          icon: Terminal,
          target: {
            name: 'code-editor',
            projectId: resolvedActiveProjectId || undefined,
            showTerminal: true,
          },
          active:
            (route.name === 'code-editor' && Boolean(route.showTerminal)) ||
            (route.name === 'builder' && route.focusPanel === 'terminal'),
        },
      ],
    },
    {
      groupName: 'Deploy & Sync',
      items: [
        {
          id: 'deployments',
          label: 'Deployments',
          icon: Rocket,
          target: { name: 'deployments', initialTab: 'history' },
          active:
            route.name === 'deployments' &&
            (!route.initialTab || route.initialTab === 'history' || route.initialTab === 'logs'),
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
          label: 'Env Variables',
          icon: Key,
          target: { name: 'deployments', initialTab: 'env' },
          active: route.name === 'deployments' && route.initialTab === 'env',
        },
        {
          id: 'github',
          label: 'GitHub',
          icon: FolderGit2,
          target: { name: 'github' },
          active: route.name === 'github',
        },
        {
          id: 'database',
          label: 'Database',
          icon: Database,
          target: { name: 'database' },
          active: route.name === 'database',
        },
      ],
    },
    {
      groupName: 'Platform',
      items: [
        {
          id: 'integrations',
          label: 'Integrations',
          icon: Plug,
          target: { name: 'integrations' },
          active: route.name === 'integrations',
        },
        {
          id: 'billing',
          label: 'Usage & Billing',
          icon: CreditCard,
          target: { name: 'billing' },
          active: route.name === 'billing',
        },
        {
          id: 'pricing',
          label: 'Plans & Tiers',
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
          label: 'Help & Shortcuts',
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
      animate={{ width: collapsed && !isMobileDrawer ? 76 : 260 }}
      transition={{ type: 'spring', stiffness: 340, damping: 34 }}
      className="flex flex-col h-full bg-[linear-gradient(180deg,rgba(7,12,30,0.92)_0%,rgba(4,7,20,0.95)_100%)] border-r border-[#6EA8FF]/16 select-none relative z-20 overflow-hidden"
    >
      {/* Top Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#6EA8FF]/14 shrink-0">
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
            className="p-1.5 rounded-lg text-[#A99FD1] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[#A99FD1] hover:text-[#42B9FF] hover:bg-white/[0.05] transition-colors hidden lg:flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Active Workspace Switcher */}
      <div className="px-3 pt-3 pb-1 relative shrink-0" ref={workspaceRef}>
        {!collapsed || isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setWorkspaceDropdownOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#1A1432]/85 border border-white/[0.08] hover:border-[#8257FF]/45 transition-all text-left group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8257FF]/28 to-[#42B9FF]/24 border border-[#8257FF]/40 flex items-center justify-center shrink-0">
                <Layers className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#A99FD1] truncate">
                  {activeProject ? activeProject.framework : 'Workspace'}
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {activeProject?.name ?? 'Select Project'}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#A99FD1] transition-transform duration-200 shrink-0 ${
                workspaceDropdownOpen ? 'rotate-180 text-[#42B9FF]' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            title={`Active Workspace: ${activeProject?.name ?? 'None'}`}
            aria-label="Expand sidebar to switch workspace"
            className="w-full flex items-center justify-center p-2 rounded-xl bg-[#1A1432]/85 border border-white/[0.08] hover:border-[#8257FF]/45 transition-all"
          >
            <Layers className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
          </button>
        )}

        <AnimatePresence>
          {workspaceDropdownOpen && (!collapsed || isMobileDrawer) && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              className="absolute left-3 right-3 top-[62px] rounded-xl bg-[#16102B]/98 backdrop-blur-2xl border border-[#8257FF]/35 shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto"
            >
              <div className="px-3 py-1 text-[11px] font-medium text-[#A99FD1]">
                Switch Workspace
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
                      } else if (route.name === 'ai-builder') {
                        onNavigate({ name: 'ai-builder', projectId: proj.id });
                      } else if (route.name === 'code-editor') {
                        onNavigate({ name: 'code-editor', projectId: proj.id, showTerminal: route.showTerminal });
                      } else if (route.name === 'live-preview') {
                        onNavigate({ name: 'live-preview', projectId: proj.id });
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors text-left ${
                      isSelected
                        ? 'bg-[#8257FF]/22 text-white font-semibold'
                        : 'text-[#DCD4F5] hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{proj.name}</div>
                      <div className="text-[11px] text-[#A99FD1] truncate">{proj.framework}</div>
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
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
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
          <div key={group.groupName} className="space-y-0.5">
            {(!collapsed || isMobileDrawer) && (
              <div className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-[#A99FD1]/75">
                {group.groupName}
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
                  className={`w-full relative flex items-center gap-3 py-2 text-[13px] font-medium rounded-xl transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF] group ${
                    collapsed && !isMobileDrawer ? 'px-0 justify-center' : 'px-3'
                  } ${item.active ? 'text-white font-semibold' : 'text-[#A99FD1] hover:text-white'}`}
                >
                  {item.active && (
                    <>
                      <motion.span
                        layoutId={isMobileDrawer ? 'pf-sidebar-active-mobile' : 'pf-sidebar-active'}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#42B9FF]/20 via-[#6366F1]/14 to-[#8257FF]/12 border border-[#42B9FF]/36 shadow-[0_0_22px_rgba(66,185,255,0.16)]"
                        aria-hidden="true"
                      />
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-[#42B9FF] to-[#8257FF] shadow-[0_0_10px_rgba(66,185,255,0.8)]"
                        aria-hidden="true"
                      />
                    </>
                  )}

                  {!item.active && (
                    <span
                      className="absolute inset-0 rounded-xl bg-white/[0.04] opacity-0 group-hover:opacity-100 transition-opacity duration-150"
                      aria-hidden="true"
                    />
                  )}

                  <Icon
                    className={`relative z-10 w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                      item.active
                        ? 'text-[#42B9FF] drop-shadow-[0_0_8px_rgba(66,185,255,0.55)]'
                        : 'text-[#A99FD1] group-hover:text-white'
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
        <div className="mx-3 mb-3 p-3.5 rounded-2xl bg-gradient-to-br from-[#8257FF]/16 via-[#1A1432]/90 to-[#42B9FF]/10 border border-white/[0.08] relative overflow-hidden shrink-0">
          <div className="flex items-center justify-between gap-2 relative z-10">
            <span className="text-xs font-semibold text-white">{user.plan} Workspace</span>
            <Sparkles className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
          </div>
          <p className="text-[11px] text-[#A99FD1] mt-1 leading-relaxed relative z-10">
            AI generation, live sandboxes &amp; Postgres runtime.
          </p>
          <button
            type="button"
            onClick={() => {
              onNavigate({ name: 'pricing' });
              setMobileOpen(false);
            }}
            className="mt-2.5 w-full py-1.5 text-[11px] font-semibold text-center rounded-lg bg-[#080817]/80 border border-[#8257FF]/35 text-white hover:border-[#42B9FF]/50 hover:bg-[#8257FF]/20 transition-all"
          >
            Manage Plan
          </button>
        </div>
      )}

      {/* User profile menu */}
      <div className="p-3 border-t border-white/[0.06] bg-[#0B0918]/90 relative shrink-0" ref={profileRef}>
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
            <FallbackImage
              src={user.avatarUrl}
              alt={user.name}
              className="w-8 h-8 rounded-lg object-cover border border-[#8257FF]/35 shrink-0"
            />
            {(!collapsed || isMobileDrawer) && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{user.name}</div>
                <div className="text-[11px] text-[#A99FD1] truncate">{user.plan} Plan</div>
              </div>
            )}
          </div>
          {(!collapsed || isMobileDrawer) && (
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#A99FD1] shrink-0 transition-transform duration-150 ${
                profileMenuOpen ? 'rotate-180 text-[#42B9FF]' : ''
              }`}
              aria-hidden="true"
            />
          )}
        </button>

        <AnimatePresence>
          {profileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className={`absolute bottom-16 rounded-xl bg-[#16102B]/98 backdrop-blur-2xl border border-[#8257FF]/35 shadow-2xl py-1.5 z-40 ${
                collapsed && !isMobileDrawer ? 'left-16 w-52' : 'left-3 right-3'
              }`}
            >
              <div className="px-3.5 py-2 border-b border-white/[0.08]">
                <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                <p className="text-[11px] text-[#A99FD1] truncate">{user.email}</p>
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
                className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-[#A99FD1] hover:text-white hover:bg-[#8257FF]/15 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-[#A99FD1]" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );

  return (
    <div
      className={`${
        fullBleed ? 'h-screen overflow-hidden' : 'min-h-screen overflow-x-hidden'
      } bg-[#040714] text-white flex relative`}
    >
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
              className="fixed inset-0 bg-[#040714]/88"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: -270 }}
              animate={{ x: 0 }}
              exit={{ x: -270 }}
              transition={{ type: 'spring', stiffness: 340, damping: 34 }}
              className="relative z-10 h-full"
            >
              {renderSidebar(false, true)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 relative z-10 ${fullBleed ? 'min-h-0 h-full overflow-hidden' : ''}`}>
        <header className="h-16 px-5 md:px-8 border-b border-[#6EA8FF]/14 bg-[#050919]/82 sticky top-0 z-30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#A9B5DC] hover:text-white hover:bg-white/[0.06]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs md:text-sm min-w-0">
              <button
                type="button"
                onClick={() => onNavigate({ name: 'dashboard' })}
                className="text-[#A9B5DC] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                ProjectForge
              </button>
              {breadcrumbs && breadcrumbs.length > 0 ? (
                breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-2 min-w-0">
                      <ChevronRight className="w-3.5 h-3.5 text-[#42B9FF]/65 shrink-0" aria-hidden="true" />
                      {crumb.onClick && !isLast ? (
                        <button
                          type="button"
                          onClick={crumb.onClick}
                          className="text-[#A9B5DC] hover:text-white transition-colors truncate whitespace-nowrap"
                        >
                          {crumb.label}
                        </button>
                      ) : (
                        <span className={`${isLast ? 'font-semibold text-white' : 'text-[#A9B5DC]'} truncate`}>
                          {crumb.label}
                        </span>
                      )}
                    </span>
                  );
                })
              ) : (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#42B9FF]/65 shrink-0" aria-hidden="true" />
                  <span className="font-semibold text-white truncate">{breadcrumb}</span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleSpaceMotion}
              title={motionPaused ? 'Resume 3D space motion' : 'Pause 3D space motion'}
              aria-label={motionPaused ? 'Resume 3D space motion' : 'Pause 3D space motion'}
              className="p-2 rounded-xl border border-[#6EA8FF]/18 bg-[#0A122E]/82 text-[#A9B5DC] hover:text-[#42B9FF] hover:border-[#42B9FF]/45 transition-colors hidden sm:inline-flex"
            >
              {motionPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setHelpModalOpen(true)}
              title="Help & Shortcuts"
              aria-label="Help & Keyboard Shortcuts"
              className="p-2 rounded-xl border border-[#6EA8FF]/18 bg-[#0A122E]/82 text-[#A9B5DC] hover:text-white hover:border-[#42B9FF]/45 transition-colors hidden sm:inline-flex"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </header>

        <main
          className={
            fullBleed
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden p-0'
              : 'flex-1 overflow-y-auto p-5 md:p-8'
          }
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={`${route.name}-${route.name === 'deployments' ? route.initialTab ?? 'history' : ''}`}
              initial={{ opacity: 0, y: fullBleed ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: fullBleed ? 0 : -4 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={fullBleed ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : undefined}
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
          <div className="rounded-xl bg-[#080817] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Keyboard className="w-4 h-4 text-[#42B9FF]" />
              <span>IDE Keyboard Shortcuts</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#1A1432]/85 border border-white/[0.07]">
                <span className="text-[#DCD4F5]">Save current file</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#42B9FF]">
                  Cmd / Ctrl + S
                </kbd>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#1A1432]/85 border border-white/[0.07]">
                <span className="text-[#DCD4F5]">Send AI Builder prompt</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#8257FF]">
                  Cmd / Ctrl + Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#1A1432]/85 border border-white/[0.07]">
                <span className="text-[#DCD4F5]">Newline in prompt</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#A99FD1]">
                  Shift + Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#1A1432]/85 border border-white/[0.07]">
                <span className="text-[#DCD4F5]">Close dialogs</span>
                <kbd className="px-2 py-0.5 rounded bg-[#080817] border border-[#8257FF]/25 font-mono text-[11px] text-[#A99FD1]">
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
              className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] hover:border-[#8257FF]/50 text-left transition-all group"
            >
              <BookOpen className="w-4 h-4 text-[#8257FF] mb-2" />
              <div className="text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors">
                Explore Starter Templates
              </div>
              <p className="text-[11px] text-[#A99FD1] mt-1">
                Launch pre-configured full-stack apps with schemas and live previews.
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setHelpModalOpen(false);
                onNavigate({ name: 'integrations' });
              }}
              className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] hover:border-[#42B9FF]/50 text-left transition-all group"
            >
              <Plug className="w-4 h-4 text-[#42B9FF] mb-2" />
              <div className="text-xs font-semibold text-white group-hover:text-[#42B9FF] transition-colors">
                Configure API &amp; Cloud Providers
              </div>
              <p className="text-[11px] text-[#A99FD1] mt-1">
                Verify Gemini, OpenAI, Anthropic, GitHub OAuth, Supabase, and E2B keys.
              </p>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
