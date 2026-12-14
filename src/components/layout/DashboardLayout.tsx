import { useState, type ReactNode } from 'react';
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
  Plug,
  Plus,
  Rocket,
  Settings,
  ShieldCheck,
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
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const navItems: {
    id: string;
    label: string;
    icon: typeof LayoutDashboard;
    target: AppRoute;
    active: boolean;
  }[] = [
    {
      id: 'overview',
      label: 'Overview',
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
      id: 'database',
      label: 'Database',
      icon: Database,
      target: { name: 'database' },
      active: route.name === 'database',
    },
    {
      id: 'github',
      label: 'GitHub',
      icon: FolderGit2,
      target: { name: 'github' },
      active: route.name === 'github',
    },
    {
      id: 'integrations',
      label: 'Integrations',
      icon: Plug,
      target: { name: 'integrations' },
      active: route.name === 'integrations',
    },
    {
      id: 'deployments',
      label: 'Deployments',
      icon: Rocket,
      target: { name: 'deployments' },
      active: route.name === 'deployments',
    },
    {
      id: 'pricing',
      label: 'Pricing',
      icon: Tags,
      target: { name: 'pricing' },
      active: route.name === 'pricing',
    },
    {
      id: 'billing',
      label: 'Billing',
      icon: CreditCard,
      target: { name: 'billing' },
      active: route.name === 'billing',
    },
    ...(isAdmin
      ? [
          {
            id: 'admin',
            label: 'Admin',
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

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0C0C0F] border-r border-zinc-800/80 w-64 shrink-0">
      <div className="h-16 px-5 flex items-center justify-between border-b border-zinc-800/80">
        <BrandMark onClick={() => handleNavClick({ name: 'landing' })} />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-md text-zinc-400 hover:text-zinc-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.target)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                item.active
                  ? 'bg-zinc-800/90 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/70'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${item.active ? 'text-violet-400' : 'text-zinc-500'}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* User profile menu */}
      <div className="p-3 border-t border-zinc-800/80 relative">
        <button
          type="button"
          onClick={() => setProfileMenuOpen((prev) => !prev)}
          aria-expanded={profileMenuOpen}
          className="w-full flex items-center justify-between gap-2.5 p-2 rounded-lg hover:bg-zinc-900/80 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FallbackImage
              src={user.avatarUrl}
              alt={user.name}
              className="w-8 h-8 rounded-lg object-cover shrink-0 border border-zinc-800"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-zinc-100 truncate">{user.name}</div>
              <div className="text-[11px] text-zinc-500 truncate">{user.plan} Plan</div>
            </div>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
        </button>

        {profileMenuOpen && (
          <div className="absolute bottom-16 left-3 right-3 rounded-lg bg-[#111114] border border-zinc-800 shadow-xl py-1.5 z-30">
            <div className="px-3 py-2 border-b border-zinc-800/80">
              <p className="text-xs font-medium text-zinc-200 truncate">{user.email}</p>
              <p className="text-[11px] text-zinc-500 truncate">{user.role}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                handleNavClick({ name: 'billing' });
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800/70 transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>Billing &amp; Usage</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                handleNavClick({ name: 'settings' });
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800/70 transition-colors"
            >
              <Settings className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>Workspace Settings</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                onSignOut();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:bg-zinc-800/70 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-6 border-b border-zinc-800/80 bg-[#09090B] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-500 whitespace-nowrap">Workspace</span>
              <span className="text-zinc-600" aria-hidden="true">/</span>
              <span className="font-medium text-zinc-100 truncate">{breadcrumb}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenCreateProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Create New Project</span>
          </button>
        </header>

        <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
}
