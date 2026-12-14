import { useState, type ReactNode, useEffect } from 'react';
import {
  ChevronDown,
  Code2,
  CreditCard,
  Database,
  FolderGit2,
  FolderKanban,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Rocket,
  Settings,
  ShieldCheck,
  Sparkles,
  Tags,
  X,
} from 'lucide-react';
import type { AppRoute, UserProfile } from '../../types';
import { BrandMark } from '../ui/BrandMark';
import { FallbackImage } from '../ui/FallbackImage';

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
      // storage quota or private browsing
    }
  }, [isCollapsed]);

  const navItems: {
    id: string;
    label: string;
    icon: typeof LayoutDashboard;
    target: AppRoute;
    active: boolean;
  }[] = [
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
      icon: Code2,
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
    {
      id: 'deployments',
      label: 'Deployments',
      icon: Rocket,
      target: { name: 'deployments' },
      active: route.name === 'deployments',
    },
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
  ];

  const handleNavClick = (target: AppRoute) => {
    onNavigate(target);
    setMobileOpen(false);
  };

  const renderSidebar = (collapsed: boolean, isMobileDrawer = false) => (
    <div
      className={`flex flex-col h-full bg-[#111114] border-r border-zinc-800/80 transition-all duration-200 select-none ${
        collapsed && !isMobileDrawer ? 'w-20' : 'w-64'
      }`}
    >
      {/* Top Header & Brand */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-800/80">
        <BrandMark
          compact={collapsed && !isMobileDrawer}
          onClick={() => handleNavClick({ name: 'landing' })}
        />

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/60 transition-colors hidden lg:flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Main Navigation Links */}
      <nav
        className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
        aria-label="Workspace navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.target)}
              title={collapsed && !isMobileDrawer ? item.label : undefined}
              className={`w-full relative flex items-center gap-3 py-2.5 text-xs font-medium rounded-xl transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 group ${
                collapsed && !isMobileDrawer ? 'px-0 justify-center' : 'px-3'
              } ${
                item.active
                  ? 'bg-gradient-to-r from-violet-500/15 to-blue-500/10 text-violet-200 border border-violet-500/30 font-semibold shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50'
              }`}
            >
              {/* Active Indicator Bar */}
              {item.active && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-violet-400"
                  aria-hidden="true"
                />
              )}

              <Icon
                className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-110 ${
                  item.active ? 'text-violet-400' : 'text-zinc-400 group-hover:text-zinc-200'
                }`}
                aria-hidden="true"
              />

              {(!collapsed || isMobileDrawer) && (
                <span className="truncate">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quick AI Pro Badge in expanded state */}
      {(!collapsed || isMobileDrawer) && (
        <div className="mx-3 mb-3 p-3 rounded-xl bg-[#18181B] border border-zinc-800/80">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span className="text-xs font-medium text-zinc-200">{user.plan} Workspace</span>
          </div>
          <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
            Multi-model AI synthesis, Supabase Studio &amp; Git sync active.
          </p>
          <button
            type="button"
            onClick={() => handleNavClick({ name: 'pricing' })}
            className="mt-2.5 w-full py-1 text-[11px] font-medium text-center rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 hover:bg-violet-500/25 transition-colors"
          >
            Upgrade Plan
          </button>
        </div>
      )}

      {/* User profile menu */}
      <div className="p-3 border-t border-zinc-800/80 relative">
        <button
          type="button"
          onClick={() => setProfileMenuOpen((prev) => !prev)}
          aria-expanded={profileMenuOpen}
          aria-label="User account menu"
          className={`w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-zinc-800/70 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
            collapsed && !isMobileDrawer ? 'justify-center px-0' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FallbackImage
              src={user.avatarUrl}
              alt={user.name}
              className="w-8 h-8 rounded-lg object-cover shrink-0 border border-zinc-700/80"
            />
            {(!collapsed || isMobileDrawer) && (
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-100 truncate">{user.name}</div>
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
            className={`absolute bottom-16 rounded-xl bg-[#18181B] border border-zinc-800 shadow-2xl py-1.5 z-40 animate-in fade-in-50 zoom-in-95 duration-150 ${
              collapsed && !isMobileDrawer ? 'left-16 w-52' : 'left-3 right-3'
            }`}
          >
            <div className="px-3.5 py-2 border-b border-zinc-800/80">
              <p className="text-xs font-medium text-zinc-100 truncate">{user.name}</p>
              <p className="text-[11px] text-zinc-400 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                handleNavClick({ name: 'billing' });
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>Usage &amp; Billing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                handleNavClick({ name: 'settings' });
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <Settings className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>Workspace Settings</span>
            </button>
            <div className="my-1 border-t border-zinc-800/80" />
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                onSignOut();
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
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
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Collapsible Sidebar */}
      <aside className="hidden lg:block shrink-0">
        {renderSidebar(isCollapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full">{renderSidebar(false, true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-6 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs md:text-sm min-w-0">
              <span className="text-zinc-400 whitespace-nowrap">Workspace</span>
              <span className="text-zinc-600" aria-hidden="true">/</span>
              <span className="font-semibold text-zinc-100 truncate">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white rounded-lg bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 shadow-lg shadow-violet-900/20 hover:shadow-violet-800/40 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 active:scale-95"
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
