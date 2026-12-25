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
  PanelRightOpen,
  Pause,
  Play,
  Plug,
  Plus,
  Rocket,
  Save,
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
  saveStatus?: 'saved' | 'unsaved' | 'saving' | 'idle';
  rightPanelOpen?: boolean;
  rightPanelAvailable?: boolean;
  onToggleRightPanel?: () => void;
  rightPanel?: ReactNode;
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
  saveStatus = 'idle',
  rightPanelOpen = false,
  rightPanelAvailable = false,
  onToggleRightPanel,
  rightPanel,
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
  const [rightWidthPx, setRightWidthPx] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('pf_right_ai_width') || '360');
      return Number.isFinite(saved) ? Math.min(520, Math.max(300, saved)) : 360;
    } catch {
      return 360;
    }
  });
  const [resizingRight, setResizingRight] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [workspaceDropdownOpen, setWorkspaceDropdownOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const { paused: motionPaused, togglePaused: toggleSpaceMotion } = useSpaceMotion();

  useEffect(() => {
    if (!resizingRight) return;
    const onMove = (e: PointerEvent) => {
      const next = Math.min(520, Math.max(300, window.innerWidth - e.clientX));
      setRightWidthPx(next);
    };
    const onUp = () => {
      setResizingRight(false);
      try {
        localStorage.setItem('pf_right_ai_width', String(Math.round(rightWidthPx)));
      } catch {
        // ignore
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingRight, rightWidthPx]);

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
      groupName: 'Studio',
      items: [
        {
          id: 'dashboard',
          label: 'Command Center',
          icon: LayoutDashboard,
          target: { name: 'dashboard' },
          active: route.name === 'dashboard',
        },
        {
          id: 'projects',
          label: 'Projects',
          icon: FolderKanban,
          target: { name: 'projects' },
          active: route.name === 'projects',
        },
        {
          id: 'ai-builder',
          label: 'AI Studio',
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
          label: 'Code Lab',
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
          label: 'Preview Station',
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
      groupName: 'Infrastructure',
      items: [
        {
          id: 'deployments',
          label: 'Deployment Hub',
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
          id: 'integrations',
          label: 'Connections',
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
        {
          id: 'database',
          label: 'Database Core',
          icon: Database,
          target: { name: 'database' },
          active: route.name === 'database',
        },
      ],
    },
    {
      groupName: 'Control Center',
      items: [
        {
          id: 'billing',
          label: 'Analytics',
          icon: CreditCard,
          target: { name: 'billing' },
          active: route.name === 'billing',
        },
        {
          id: 'templates',
          label: 'Templates',
          icon: LayoutTemplate,
          target: { name: 'templates' },
          active: route.name === 'templates',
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

      {/* Main Center + Persistent Right AI Panel */}
      <div className={`flex-1 flex flex-col min-w-0 relative z-10 ${fullBleed ? 'min-h-0 h-full overflow-hidden' : ''}`}>
        <header className="h-16 px-4 md:px-6 pf-station-bar sticky top-0 z-30 flex items-center justify-between gap-3 shrink-0">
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
                className="text-[#A9B5DC] hover:text-white transition-colors whitespace-nowrap shrink-0 hidden sm:inline"
              >
                ProjectForge
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#42B9FF]/65 shrink-0 hidden sm:inline" aria-hidden="true" />
              {breadcrumbs && breadcrumbs.length > 0 ? (
                breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-2 min-w-0">
                      {idx > 0 && (
                        <ChevronRight className="w-3.5 h-3.5 text-[#42B9FF]/65 shrink-0" aria-hidden="true" />
                      )}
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
                <span className="font-semibold text-white truncate">{breadcrumb}</span>
              )}
            </nav>

            {saveStatus !== 'idle' && (
              <span
                className={`hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-mono shrink-0 ${
                  saveStatus === 'saving'
                    ? 'border-[#42B9FF]/35 bg-[#42B9FF]/12 text-[#7DD3FC]'
                    : saveStatus === 'unsaved'
                      ? 'border-[#8257FF]/45 bg-[#8257FF]/15 text-[#DDD6FE]'
                      : 'border-[#6EA8FF]/20 bg-[#0A122E]/70 text-[#A9B5DC]'
                }`}
              >
                <Save className="w-2.5 h-2.5" aria-hidden="true" />
                <span>
                  {saveStatus === 'saving'
                    ? 'Saving...'
                    : saveStatus === 'unsaved'
                      ? 'Unsaved'
                      : 'Saved'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {projects.length > 0 && (
              <select
                aria-label="Active project selector"
                value={resolvedActiveProjectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  onSelectProject(nextId);
                  if (route.name === 'builder') {
                    onNavigate({ name: 'builder', projectId: nextId, focusPanel: route.focusPanel });
                  } else if (route.name === 'ai-builder') {
                    onNavigate({ name: 'ai-builder', projectId: nextId });
                  } else if (route.name === 'code-editor') {
                    onNavigate({ name: 'code-editor', projectId: nextId, showTerminal: route.showTerminal });
                  } else if (route.name === 'live-preview') {
                    onNavigate({ name: 'live-preview', projectId: nextId });
                  }
                }}
                className="hidden md:block px-2.5 py-1.5 rounded-xl bg-[#0A122E]/90 border border-[#6EA8FF]/22 text-xs text-white focus:outline-none focus:border-[#42B9FF] max-w-[165px] truncate"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() =>
                onNavigate({
                  name: 'live-preview',
                  projectId: resolvedActiveProjectId || undefined,
                })
              }
              title="Preview Station"
              aria-label="Open Preview Station"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#6EA8FF]/20 bg-[#0A122E]/82 text-xs font-medium text-[#DDE7FF] hover:text-white hover:border-[#42B9FF]/50 transition-colors whitespace-nowrap"
            >
              <MonitorPlay className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span className="hidden xl:inline">Preview</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ name: 'deployments', initialTab: 'history' })}
              title="Deployment Hub"
              aria-label="Open Deployment Hub"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#6EA8FF]/20 bg-[#0A122E]/82 text-xs font-medium text-[#DDE7FF] hover:text-white hover:border-[#42B9FF]/50 transition-colors whitespace-nowrap"
            >
              <Rocket className="w-3.5 h-3.5 text-[#C4B5FD]" aria-hidden="true" />
              <span className="hidden xl:inline">Deploy</span>
            </button>

            {rightPanelAvailable && onToggleRightPanel && (
              <button
                type="button"
                onClick={onToggleRightPanel}
                title={rightPanelOpen ? 'Hide AI Copilot' : 'Open AI Copilot'}
                aria-label={rightPanelOpen ? 'Hide AI Copilot' : 'Open AI Copilot'}
                aria-pressed={rightPanelOpen}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                  rightPanelOpen
                    ? 'bg-[#8257FF]/24 border-[#42B9FF]/55 text-white shadow-[0_0_16px_rgba(66,185,255,0.2)]'
                    : 'bg-[#0A122E]/82 border-[#6EA8FF]/20 text-[#A9B5DC] hover:text-white hover:border-[#42B9FF]/50'
                }`}
              >
                {rightPanelOpen ? (
                  <Sparkles className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                )}
                <span className="hidden lg:inline">AI Copilot</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleSpaceMotion}
              title={motionPaused ? 'Resume 3D space motion' : 'Pause 3D space motion'}
              aria-label={motionPaused ? 'Resume 3D space motion' : 'Pause 3D space motion'}
              className="p-2 rounded-xl border border-[#6EA8FF]/18 bg-[#0A122E]/82 text-[#A9B5DC] hover:text-[#42B9FF] hover:border-[#42B9FF]/45 transition-colors hidden sm:inline-flex"
            >
              {motionPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ name: 'settings' })}
              title="Settings & Profile"
              aria-label="Open Settings and Profile"
              className="p-1 rounded-xl border border-[#6EA8FF]/20 bg-[#0A122E]/82 hover:border-[#42B9FF]/45 transition-colors hidden sm:inline-flex shrink-0"
            >
              <FallbackImage
                src={user.avatarUrl}
                alt={user.name}
                className="w-6 h-6 rounded-lg object-cover"
              />
            </button>

            <button
              type="button"
              onClick={onOpenCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">New</span>
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 flex relative overflow-hidden">
          <main
            className={
              fullBleed
                ? 'flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden p-0'
                : 'flex-1 min-w-0 overflow-y-auto p-5 md:p-8'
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

          {/* Persistent Desktop Right AI Panel (with resize handle) */}
          {rightPanelAvailable && rightPanelOpen && rightPanel && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize AI Copilot panel"
                onPointerDown={() => setResizingRight(true)}
                className="hidden xl:flex w-1.5 cursor-col-resize items-center justify-center pf-cockpit-divider hover:bg-[#42B9FF]/45 transition-colors shrink-0 group"
              >
                <div className="w-0.5 h-10 rounded-full bg-[#6EA8FF]/28 group-hover:bg-[#7DD3FC]" />
              </div>
              <div
                style={{ width: rightWidthPx }}
                className={`hidden xl:flex flex-col shrink-0 min-h-0 overflow-hidden ${
                  fullBleed ? 'h-full' : 'h-[calc(100vh-4rem)] sticky top-16'
                }`}
              >
                {rightPanel}
              </div>
            </>
          )}

          {/* Mobile / Tablet Slide-Over Right AI Panel Drawer */}
          <AnimatePresence>
            {rightPanelAvailable && rightPanelOpen && rightPanel && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 xl:hidden flex justify-end"
              >
                <div
                  className="fixed inset-0 bg-[#040714]/75"
                  onClick={onToggleRightPanel}
                />
                <motion.div
                  initial={{ x: '100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '100%' }}
                  transition={{ type: 'spring', stiffness: 360, damping: 36 }}
                  className="relative z-10 w-full max-w-[380px] h-full"
                >
                  {rightPanel}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {resizingRight && <div className="fixed inset-0 z-50 cursor-col-resize" />}
        </div>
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
