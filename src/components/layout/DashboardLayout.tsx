import { useState, type ReactNode, useEffect } from 'react';
import {
  ChevronDown,
  Code2,
  CreditCard,
  Database,
  FolderGit2,
  FolderKanban,
  Globe,
  Key,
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
import type { AppRoute, UserProfile } from '../../types';
import { BrandMark } from '../ui/BrandMark';
import { FallbackImage } from '../ui/FallbackImage';
import { AnimatedRedBackground } from './AnimatedRedBackground';

interface DashboardLayoutProps {
  route: AppRoute;
  user: UserProfile;
  isAdmin?: boolean;
  activeProjectId: string;
  breadcrumb: string;
  onNavigate: (route: AppRoute) => void;
  onOpenCreateProject: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

interface NavItemConfig {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  target: AppRoute;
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
  activeProjectId,
  breadcrumb,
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

  useEffect(() => {
    try {
      localStorage.setItem('pf_sidebar_collapsed', String(isCollapsed));
    } catch {
      // ignore
    }
  }, [isCollapsed]);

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
          target: { name: 'builder', projectId: activeProjectId },
          active: route.name === 'builder',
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
          target: { name: 'builder', projectId: activeProjectId },
          active: route.name === 'builder',
        },
        {
          id: 'live-preview',
          label: 'Live Preview',
          icon: MonitorPlay,
          target: { name: 'builder', projectId: activeProjectId },
          active: route.name === 'builder',
        },
        {
          id: 'terminal',
          label: 'Terminal',
          icon: Terminal,
          target: { name: 'builder', projectId: activeProjectId },
          active: route.name === 'builder',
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
          target: { name: 'deployments' },
          active: route.name === 'deployments',
        },
        {
          id: 'domains',
          label: 'Domains',
          icon: Globe,
          target: { name: 'deployments' },
          active: route.name === 'deployments',
        },
        {
          id: 'env-vars',
          label: 'Environment Variables',
          icon: Key,
          target: { name: 'settings' },
          active: route.name === 'settings',
        },
      ],
    },
    {
      groupName: 'PREFERENCES',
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
      ],
    },
  ];

  const handleNavClick = (target: AppRoute) => {
    onNavigate(target);
    setMobileOpen(false);
  };

  const renderSidebar = (collapsed: boolean, isMobileDrawer = false) => (
    <div
      className={`flex flex-col h-full bg-[#0a0b12] border-r border-purple-500/15 transition-all duration-300 select-none relative z-20 ${
        collapsed && !isMobileDrawer ? 'w-20' : 'w-68'
      }`}
    >
      {/* Top Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-purple-500/15 bg-[#0a0b12]/95 backdrop-blur-md">
        <BrandMark
          compact={collapsed && !isMobileDrawer}
          onClick={() => handleNavClick({ name: 'landing' })}
        />

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-purple-500/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-purple-400 hover:bg-purple-500/10 transition-colors hidden lg:flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav
        className="flex-1 px-3 py-4 space-y-6 overflow-y-auto"
        aria-label="Workspace navigation"
      >
        {navGroups.map((group) => (
          <div key={group.groupName} className="space-y-1">
            {(!collapsed || isMobileDrawer) && (
              <div className="px-3 pb-1.5 text-[10px] font-bold tracking-widest text-purple-400 uppercase">
                {group.groupName}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={`${group.groupName}-${item.id}`}
                  type="button"
                  onClick={() => handleNavClick(item.target)}
                  title={collapsed && !isMobileDrawer ? item.label : undefined}
                  className={`w-full relative flex items-center gap-3 py-2 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 group ${
                    collapsed && !isMobileDrawer ? 'px-0 justify-center' : 'px-3'
                  } ${
                    item.active
                      ? 'bg-gradient-to-r from-purple-600/25 via-indigo-600/15 to-transparent text-white border border-purple-500/35 font-semibold shadow-[0_0_20px_rgba(147,51,234,0.2)]'
                      : 'text-zinc-400 hover:text-white hover:bg-purple-500/8'
                  }`}
                >
                  {/* Glowing Active Indicator Bar */}
                  {item.active && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-gradient-to-b from-purple-400 to-indigo-500 shadow-[0_0_10px_#9333EA]"
                      aria-hidden="true"
                    />
                  )}

                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      item.active
                        ? 'text-purple-400 drop-shadow-[0_0_8px_rgba(168,85,247,0.7)]'
                        : 'text-zinc-400 group-hover:text-purple-300'
                    }`}
                    aria-hidden="true"
                  />

                  {(!collapsed || isMobileDrawer) && (
                    <span className="truncate">{item.label}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* AI Pro Card in expanded state */}
      {(!collapsed || isMobileDrawer) && (
        <div className="mx-3 mb-3 p-3.5 rounded-xl bg-gradient-to-br from-purple-950/40 via-indigo-950/30 to-[#0f111a] border border-purple-500/25 shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/10 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center gap-2 relative z-10">
            <Sparkles className="w-3.5 h-3.5 text-purple-400 animate-pulse" />
            <span className="text-xs font-semibold text-white">{user.plan} Cloud Tier</span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed relative z-10">
            Gemini 4 Hydrogen AI engine &amp; Postgres compute active.
          </p>
          <button
            type="button"
            onClick={() => handleNavClick({ name: 'pricing' })}
            className="mt-2.5 w-full py-1.5 text-[11px] font-semibold text-center rounded-lg bg-purple-600/20 border border-purple-500/40 text-purple-300 hover:bg-purple-600/35 hover:text-white transition-all"
          >
            Upgrade Workspace
          </button>
        </div>
      )}

      {/* User profile menu */}
      <div className="p-3 border-t border-purple-500/15 bg-[#0a0b12] relative">
        <button
          type="button"
          onClick={() => setProfileMenuOpen((prev) => !prev)}
          aria-expanded={profileMenuOpen}
          aria-label="User account menu"
          className={`w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-purple-500/10 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
            collapsed && !isMobileDrawer ? 'justify-center px-0' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <FallbackImage
                src={user.avatarUrl}
                alt={user.name}
                className="w-8 h-8 rounded-lg object-cover border border-purple-500/30"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_6px_#9333EA]" />
            </div>
            {(!collapsed || isMobileDrawer) && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{user.name}</div>
                <div className="text-[11px] text-zinc-400 truncate">{user.plan} Plan</div>
              </div>
            )}
          </div>
          {(!collapsed || isMobileDrawer) && (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {profileMenuOpen && (
          <div
            className={`absolute bottom-16 rounded-xl bg-[#0f111a] border border-purple-500/35 shadow-2xl py-1.5 z-40 animate-in fade-in-50 zoom-in-95 duration-150 ${
              collapsed && !isMobileDrawer ? 'left-16 w-52' : 'left-3 right-3'
            }`}
          >
            <div className="px-3.5 py-2 border-b border-purple-500/15">
              <p className="text-xs font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] text-zinc-400 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                handleNavClick({ name: 'billing' });
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-zinc-300 hover:bg-purple-500/15 hover:text-white transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
              <span>Usage &amp; Billing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                handleNavClick({ name: 'settings' });
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-zinc-300 hover:bg-purple-500/15 hover:text-white transition-colors"
            >
              <Settings className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
              <span>Workspace Settings</span>
            </button>
            <div className="my-1 border-t border-purple-500/15" />
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                onSignOut();
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-rose-400 hover:bg-rose-500/15 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#07080f] text-white flex relative overflow-x-hidden">
      {/* Futuristic Animated Ambient Background Layer */}
      <AnimatedRedBackground />

      {/* Desktop Collapsible Sidebar */}
      <aside className="hidden lg:block shrink-0 relative z-20">
        {renderSidebar(isCollapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/85 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full">{renderSidebar(false, true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <header className="h-16 px-6 border-b border-purple-500/15 bg-[#07080f]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-white hover:bg-purple-500/10"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs md:text-sm min-w-0">
              <span className="text-zinc-400 whitespace-nowrap">Universe</span>
              <span className="text-purple-500/40" aria-hidden="true">/</span>
              <span className="font-semibold text-white truncate">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="btn-purple-gradient inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Project</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
}
