import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  FolderGit2,
  HardDriveUpload,
  Palette,
  RefreshCw,
  Rocket,
  RotateCcw,
  Sparkles,
  User,
} from 'lucide-react';
import { fetchGitHubAuthStatus } from '../services/githubService';
import { fetchDatabaseStatus } from '../services/supabaseService';
import type {
  AIModelId,
  AIModelOption,
  CloudProviderInfo,
  GitHubAuthStatus,
  LocalMigrationCandidate,
  ProjectSettingsConfig,
  SupabaseConnectionStatus,
  UserProfile,
  WorkspaceUiPreferences,
} from '../types';
import { FallbackImage } from '../components/ui/FallbackImage';

interface SettingsPageProps {
  user: UserProfile;
  models: AIModelOption[];
  cloudProviders: CloudProviderInfo[];
  selectedModel: AIModelId;
  globalSettings?: ProjectSettingsConfig;
  isAuthenticated?: boolean;
  profileSaving?: boolean;
  localImportCandidates?: LocalMigrationCandidate[];
  isImportingLocal?: boolean;
  importLocalResult?: { importedCount: number; skippedCount: number; error?: string } | null;
  onImportLocalProjects?: (localIds?: string[]) => Promise<unknown>;
  onUpdateUser: (patch: Partial<UserProfile>) => Promise<{ ok: boolean; error?: string }> | void;
  onSaveProfileAndPreferences?: (input: {
    displayName?: string;
    roleTitle?: string;
    organization?: string;
    uiPreferences?: WorkspaceUiPreferences;
    preferences?: Partial<ProjectSettingsConfig>;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSelectModel: (modelId: AIModelId) => void;
  onResetWorkspace: () => void;
  onOpenIntegrations: () => void;
}

type SettingsTab =
  | 'profile'
  | 'appearance'
  | 'ai-models'
  | 'github'
  | 'database'
  | 'deployments';

export function SettingsPage({
  user,
  models,
  selectedModel,
  globalSettings,
  isAuthenticated = false,
  profileSaving = false,
  localImportCandidates = [],
  isImportingLocal = false,
  importLocalResult = null,
  onImportLocalProjects,
  onUpdateUser,
  onSaveProfileAndPreferences,
  onSelectModel,
  onResetWorkspace,
  onOpenIntegrations,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [email, setEmail] = useState(user.email);
  const [organization, setOrganization] = useState(user.organization || '');
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [themeMode, setThemeMode] = useState<'midnight' | 'obsidian' | 'nebula'>(
    (user.uiPreferences?.themeMode as 'midnight' | 'obsidian' | 'nebula') || 'midnight'
  );
  const [accentColor, setAccentColor] = useState<'purple' | 'blue' | 'violet'>(
    (user.uiPreferences?.accentColor as 'purple' | 'blue' | 'violet') || 'purple'
  );
  const [editorFont, setEditorFont] = useState(
    (user.uiPreferences?.editorFont as string) || 'JetBrains Mono'
  );
  const [density, setDensity] = useState<'comfortable' | 'compact'>(
    user.uiPreferences?.density === 'Compact' ? 'compact' : 'comfortable'
  );
  const [appearanceSaved, setAppearanceSaved] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  const [temperature, setTemperature] = useState(globalSettings?.aiTemperature ?? 0.4);
  const [customSystemPrompt, setCustomSystemPrompt] = useState(
    globalSettings?.customSystemPrompt ||
      'Always generate modern React 19 functional components with TypeScript and Tailwind CSS v4.'
  );
  const [aiSaved, setAiSaved] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseConnectionStatus | null>(null);
  const [githubStatus, setGithubStatus] = useState<GitHubAuthStatus | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [testingDb, setTestingDb] = useState(false);

  useEffect(() => {
    setName(user.name);
    setRole(user.role);
    setEmail(user.email);
    setOrganization(user.organization || '');
    if (user.uiPreferences) {
      if (user.uiPreferences.themeMode) {
        setThemeMode(user.uiPreferences.themeMode as 'midnight' | 'obsidian' | 'nebula');
      }
      if (user.uiPreferences.accentColor) {
        setAccentColor(user.uiPreferences.accentColor as 'purple' | 'blue' | 'violet');
      }
      if (user.uiPreferences.editorFont) {
        setEditorFont(String(user.uiPreferences.editorFont));
      }
      if (user.uiPreferences.density) {
        setDensity(user.uiPreferences.density === 'Compact' ? 'compact' : 'comfortable');
      }
    }
  }, [user]);

  useEffect(() => {
    if (!globalSettings) return;
    setTemperature(globalSettings.aiTemperature);
    if (globalSettings.customSystemPrompt !== undefined) {
      setCustomSystemPrompt(globalSettings.customSystemPrompt);
    }
  }, [globalSettings]);

  useEffect(() => {
    let active = true;
    fetchDatabaseStatus().then((res) => {
      if (active) setSupabaseStatus(res.status);
    });
    fetchGitHubAuthStatus().then((res) => {
      if (active) setGithubStatus(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const triggerDemoNotice = (msg: string) => {
    setDemoNotice(msg);
    window.setTimeout(() => setDemoNotice(null), 3000);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const trimmedName = name.trim() || user.name;
    const trimmedRole = role.trim() || user.role;
    const trimmedOrg = organization.trim();

    if (onSaveProfileAndPreferences) {
      const res = await onSaveProfileAndPreferences({
        displayName: trimmedName,
        roleTitle: trimmedRole,
        organization: trimmedOrg,
      });
      if (!res.ok) {
        setProfileError(res.error || 'Failed to save profile.');
        return;
      }
    } else {
      await onUpdateUser({ name: trimmedName, role: trimmedRole, organization: trimmedOrg });
    }
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 2400);
  };

  const handleSaveAppearance = async () => {
    setAppearanceError(null);
    if (onSaveProfileAndPreferences) {
      const res = await onSaveProfileAndPreferences({
        uiPreferences: {
          themeMode: themeMode as WorkspaceUiPreferences['themeMode'],
          accentColor,
          editorFont,
          density: density === 'compact' ? 'Compact' : 'Comfortable',
        },
      });
      if (!res.ok) {
        setAppearanceError(res.error || 'Failed to save appearance preferences.');
        return;
      }
    }
    setAppearanceSaved(true);
    window.setTimeout(() => setAppearanceSaved(false), 2400);
  };

  const handleSaveAiPrefs = async () => {
    setAiError(null);
    if (onSaveProfileAndPreferences) {
      const res = await onSaveProfileAndPreferences({
        preferences: {
          defaultModelId: selectedModel,
          aiTemperature: temperature,
          customSystemPrompt,
        },
      });
      if (!res.ok) {
        setAiError(res.error || 'Failed to save AI preferences.');
        return;
      }
    }
    setAiSaved(true);
    window.setTimeout(() => setAiSaved(false), 2400);
  };

  const handleTestDatabase = async () => {
    setTestingDb(true);
    try {
      const res = await fetchDatabaseStatus();
      setSupabaseStatus(res.status);
      triggerDemoNotice(
        res.status.connected
          ? `Live Supabase connection healthy${res.status.latencyMs ? ` (${res.status.latencyMs}ms)` : ''}.`
          : 'Database integration not connected. Set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY on server.'
      );
    } finally {
      setTestingDb(false);
    }
  };

  const tabs: { id: SettingsTab; label: string; icon: typeof User }[] = [
    { id: 'profile', label: 'Profile Settings', icon: User },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'ai-models', label: 'AI Model Preferences', icon: Sparkles },
    { id: 'github', label: 'GitHub Integration', icon: FolderGit2 },
    { id: 'database', label: 'Database Integration', icon: Database },
    { id: 'deployments', label: 'Deployment Providers', icon: Rocket },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-8 relative z-10">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Workspace Settings &amp; Preferences
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Customize your developer workspace, interface styling, AI models, and cloud infrastructure connections.
        </p>
      </div>

      {/* Tabs Bar */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#100C20]/90 border border-white/[0.08] overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active ? 'text-white' : 'text-[#B6A8D9] hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="pf-settings-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-[#8257FF]/25 border border-[#8257FF]/45"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={`relative z-10 w-3.5 h-3.5 ${active ? 'text-[#42B9FF]' : 'text-[#B6A8D9]'}`}
                aria-hidden="true"
              />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Profile Settings */}
      {activeTab === 'profile' && (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="card-glass-purple p-6 rounded-2xl space-y-6"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-white">Developer Profile</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Your personal details, organization identity, and workspace role.
              </p>
            </div>
            <FallbackImage
              src={user.avatarUrl}
              alt={user.name}
              className="w-12 h-12 rounded-xl object-cover border border-[#8257FF]/40 shadow"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pf-name" className="block text-xs font-medium text-slate-200 mb-1.5">
                Display Name
              </label>
              <input
                id="pf-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div>
              <label htmlFor="pf-role" className="block text-xs font-medium text-slate-200 mb-1.5">
                Engineering Role
              </label>
              <input
                id="pf-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div>
              <label htmlFor="pf-email" className="block text-xs font-medium text-slate-200 mb-1.5">
                Email Address
              </label>
              <input
                id="pf-email"
                type="email"
                value={email}
                disabled
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817]/60 border border-white/[0.06] text-[#B6A8D9] cursor-not-allowed"
              />
              <span className="text-[10px] text-[#B6A8D9]/70 mt-1 block">
                Managed via authenticated session.
              </span>
            </div>

            <div>
              <label htmlFor="pf-org" className="block text-xs font-medium text-slate-200 mb-1.5">
                Organization / Team
              </label>
              <input
                id="pf-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
            {profileError ? (
              <span className="text-xs text-[#C4B5FD]">{profileError}</span>
            ) : profileSaved ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#42B9FF]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Profile changes successfully saved</span>
              </span>
            ) : (
              <span className="text-xs text-[#B6A8D9]">Plan: {user.plan} Active</span>
            )}

            <button
              type="submit"
              disabled={profileSaving}
              className="btn-purple-gradient px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {profileSaving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 2: Appearance */}
      {activeTab === 'appearance' && (
        <div className="card-glass-purple p-6 rounded-2xl space-y-6">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Appearance &amp; Midnight Theme
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Customize the editor palette, electric purple/blue accent glow, typography, and viewport density.
            </p>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-200">Surface Profile</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'midnight', label: 'Midnight Navy (#080817)', desc: 'Deep midnight navy with ambient glow' },
                { id: 'obsidian', label: 'Dark Violet (#211638)', desc: 'Elevated glassmorphic violet surfaces' },
                { id: 'nebula', label: 'Sidebar Purple (#17102B)', desc: 'Balanced contrast for long coding' },
              ].map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setThemeMode(theme.id as 'midnight' | 'obsidian' | 'nebula')}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    themeMode === theme.id
                      ? 'bg-[#8257FF]/15 border-[#8257FF] text-white ring-2 ring-[#8257FF]/25'
                      : 'bg-[#080817] border-white/[0.08] text-[#B6A8D9] hover:text-white'
                  }`}
                >
                  <div className="text-xs font-bold text-white">{theme.label}</div>
                  <div className="text-[11px] text-[#B6A8D9] mt-1">{theme.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-200">Primary Accent</label>
            <div className="flex flex-wrap items-center gap-3">
              {[
                { id: 'purple', label: 'Royal Purple (#8257FF)', color: 'bg-[#8257FF]' },
                { id: 'blue', label: 'Electric Blue (#42B9FF)', color: 'bg-[#42B9FF]' },
                { id: 'violet', label: 'Soft Lavender (#C4B5FD)', color: 'bg-[#C4B5FD]' },
              ].map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setAccentColor(acc.id as 'purple' | 'blue' | 'violet')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                    accentColor === acc.id
                      ? 'bg-[#8257FF]/15 border-[#8257FF] text-white ring-2 ring-[#8257FF]/25'
                      : 'bg-[#080817] border-white/[0.08] text-[#B6A8D9] hover:text-white'
                  }`}
                >
                  <span className={`w-3 h-3 rounded-full ${acc.color}`} />
                  <span>{acc.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pf-font" className="block text-xs font-medium text-slate-200 mb-1.5">
                Code Editor Font
              </label>
              <select
                id="pf-font"
                value={editorFont}
                onChange={(e) => setEditorFont(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF] font-mono"
              >
                <option value="JetBrains Mono">JetBrains Mono (Default)</option>
                <option value="Fira Code">Fira Code</option>
                <option value="SF Mono">SF Mono</option>
                <option value="IBM Plex Mono">IBM Plex Mono</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1.5">
                Workspace Density
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['comfortable', 'compact'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDensity(d)}
                    className={`py-2 px-3 text-xs font-semibold rounded-xl border capitalize transition-colors ${
                      density === d
                        ? 'bg-[#8257FF]/20 border-[#8257FF]/55 text-white'
                        : 'bg-[#080817] border-white/[0.08] text-[#B6A8D9]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
            {appearanceError ? (
              <span className="text-xs text-[#C4B5FD]">{appearanceError}</span>
            ) : appearanceSaved ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#42B9FF]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Appearance settings applied</span>
              </span>
            ) : (
              <span className="text-xs text-[#B6A8D9]">Workspace theme preferences synced</span>
            )}

            <button
              type="button"
              disabled={profileSaving}
              onClick={() => void handleSaveAppearance()}
              className="btn-purple-gradient px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {profileSaving ? 'Applying...' : 'Apply Appearance'}
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: AI Model Preferences */}
      {activeTab === 'ai-models' && (
        <div className="card-glass-purple p-6 rounded-2xl space-y-6">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              AI Model Routing &amp; Reasoning Settings
            </h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              Control the default AI model, creativity temperature, and project instruction rules.
            </p>
          </div>

          <div>
            <label htmlFor="ai-model-sel" className="block text-xs font-medium text-slate-200 mb-1.5">
              Default AI Builder Model
            </label>
            <select
              id="ai-model-sel"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value as AIModelId)}
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id} className="bg-[#17102B]">
                  {m.name} ({m.providerLabel}) —{' '}
                  {m.configured
                    ? m.isDefault
                      ? 'Default Provider · Active'
                      : 'Configured'
                    : m.optional
                      ? `Optional · Requires ${m.envVarName}`
                      : `Requires ${m.envVarName}`}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200 font-medium">Generation Temperature</span>
              <span className="font-mono text-[#42B9FF] font-bold tabular-nums">
                {temperature.toFixed(2)} ({temperature < 0.5 ? 'Precise Code' : 'Creative Exploratory'})
              </span>
            </div>
            <input
              type="range"
              min="0.0"
              max="1.0"
              step="0.05"
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="w-full accent-[#8257FF]"
            />
            <div className="flex justify-between text-[11px] text-[#B6A8D9]">
              <span>0.0 Strict Deterministic</span>
              <span>0.4 Recommended for Code</span>
              <span>1.0 Experimental</span>
            </div>
          </div>

          <div>
            <label htmlFor="custom-sys" className="block text-xs font-medium text-slate-200 mb-1.5">
              Custom Project System Prompt
            </label>
            <textarea
              id="custom-sys"
              rows={3}
              value={customSystemPrompt}
              onChange={(e) => setCustomSystemPrompt(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF] leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
            {aiError ? (
              <span className="text-xs text-[#C4B5FD]">{aiError}</span>
            ) : aiSaved ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#42B9FF]">
                <CheckCircle2 className="w-4 h-4" />
                <span>AI model preferences updated</span>
              </span>
            ) : (
              <span className="text-xs text-[#B6A8D9]">Default workspace AI profile</span>
            )}

            <button
              type="button"
              disabled={profileSaving}
              onClick={() => void handleSaveAiPrefs()}
              className="btn-purple-gradient px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {profileSaving ? 'Saving...' : 'Save AI Preferences'}
            </button>
          </div>
        </div>
      )}

      {/* Tab 4: GitHub Integration */}
      {activeTab === 'github' && (
        <div className="card-glass-purple p-6 rounded-2xl space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-white">GitHub Integration</h2>
              <p className="text-xs text-[#B6A8D9] mt-0.5">
                Connect your GitHub account to sync repositories, push AI commits, and manage branches.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                githubStatus?.connected
                  ? 'bg-[#42B9FF]/15 text-[#42B9FF] border-[#42B9FF]/30'
                  : 'bg-[#080817] text-[#B6A8D9] border-white/[0.1]'
              }`}
            >
              {githubStatus?.connected ? 'Connected' : 'Not Connected'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200">OAuth App Client ID</span>
              <span className="font-mono text-xs text-[#B6A8D9]">
                {githubStatus?.clientIdConfigured ? 'Set on server' : 'GITHUB_CLIENT_ID missing'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200">OAuth Client Secret</span>
              <span className="font-mono text-xs text-[#B6A8D9]">
                {githubStatus?.clientSecretConfigured ? 'Set on server' : 'GITHUB_CLIENT_SECRET missing'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200">Default Commit Branch</span>
              <span className="font-mono text-xs text-white">main</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="text-xs text-[#42B9FF] hover:text-[#C4B5FD] font-semibold inline-flex items-center gap-1"
            >
              <span>Manage in Integrations Dashboard</span>
              <ExternalLink className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() =>
                triggerDemoNotice(
                  githubStatus?.connected
                    ? 'GitHub account already connected and authorized.'
                    : 'Opening GitHub OAuth flow... (Configure GITHUB_CLIENT_ID in Settings > Secrets)'
                )
              }
              className="px-4 py-2 text-xs font-semibold text-white rounded-xl bg-[#080817] hover:bg-[#8257FF]/15 border border-white/[0.1] hover:border-[#8257FF]/45 transition-colors inline-flex items-center gap-2"
            >
              <FolderGit2 className="w-3.5 h-3.5 text-[#8257FF]" />
              <span>{githubStatus?.connected ? 'Reconnect Account' : 'Connect GitHub'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 5: Database Integration */}
      {activeTab === 'database' && (
        <div className="card-glass-purple p-6 rounded-2xl space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Supabase &amp; Postgres Database Integration
              </h2>
              <p className="text-xs text-[#B6A8D9] mt-0.5">
                Connect dedicated PostgreSQL storage, visual schema editor, and authentication admin.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                supabaseStatus?.connected
                  ? 'bg-[#42B9FF]/15 text-[#42B9FF] border-[#42B9FF]/30'
                  : 'bg-[#080817] text-[#B6A8D9] border-white/[0.1]'
              }`}
            >
              {supabaseStatus?.connected ? 'Connected' : 'Not Connected'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] space-y-1.5">
              <div className="text-[#B6A8D9] font-mono text-[11px]">SUPABASE_URL</div>
              <div className="text-white font-medium truncate">
                {supabaseStatus?.urlConfigured ? 'https://****.supabase.co' : 'Not set (Demo mode)'}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] space-y-1.5">
              <div className="text-[#B6A8D9] font-mono text-[11px]">SUPABASE_DB_URL</div>
              <div className="text-white font-medium truncate">
                {supabaseStatus?.dbUrlConfigured
                  ? 'postgresql://postgres:****@db.****'
                  : 'Not set (Demo mode)'}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] text-xs space-y-2">
            <div className="font-semibold text-white">Security &amp; RLS Governance</div>
            <p className="text-[#B6A8D9] text-[11px] leading-relaxed">
              Row Level Security is enabled by default across all generated schemas. Service role keys
              remain strictly isolated on the server.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="text-xs text-[#42B9FF] hover:text-[#C4B5FD] font-semibold inline-flex items-center gap-1"
            >
              <span>Open Server Integrations Hub</span>
              <ExternalLink className="w-3 h-3" />
            </button>

            <button
              type="button"
              disabled={testingDb}
              onClick={handleTestDatabase}
              className="px-4 py-2 text-xs font-semibold text-white rounded-xl bg-[#080817] hover:bg-[#42B9FF]/15 border border-white/[0.1] hover:border-[#42B9FF]/45 transition-colors inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingDb ? 'animate-spin' : ''}`} />
              <span>{testingDb ? 'Testing Connection...' : 'Test Database Connection'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 6: Deployment Providers */}
      {activeTab === 'deployments' && (
        <div className="card-glass-purple p-6 rounded-2xl space-y-6">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Cloud Deployment Providers
            </h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              Publish applications to global edge hosting networks with custom domain routing.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {[
              {
                name: 'Vercel Edge Network',
                desc: 'Next.js & React static optimization with automatic preview branches',
                status: 'Not Connected',
              },
              {
                name: 'Cloudflare Pages',
                desc: 'Ultra-low latency edge CDN with unlimited bandwidth',
                status: 'Not Connected',
              },
              {
                name: 'AWS Amplify & ECS',
                desc: 'Isolated Docker containers with dedicated VPC networking',
                status: 'Not Connected',
              },
              {
                name: 'Docker Container Registry',
                desc: 'Standardized OCI container images pushed to your private registry',
                status: 'Not Connected',
              },
            ].map((provider) => (
              <div
                key={provider.name}
                className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] space-y-3 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{provider.name}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#211638] border border-white/[0.08] text-[#B6A8D9]">
                      {provider.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B6A8D9] mt-1.5 leading-relaxed">
                    {provider.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    triggerDemoNotice(`Connect ${provider.name} dialog opened`)
                  }
                  className="w-full py-1.5 text-xs font-semibold rounded-xl bg-[#211638] hover:bg-[#8257FF]/20 border border-white/[0.1] hover:border-[#8257FF]/45 text-white transition-colors"
                >
                  Connect Provider
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {demoNotice && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-[#211638]/95 border border-[#8257FF]/50 text-xs text-violet-200 shadow-2xl">
          {demoNotice}
        </div>
      )}

      {/* Local Storage Migration or Signed-out Sample Reset */}
      {isAuthenticated ? (
        <div className="card-glass-purple p-6 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-bold text-white">Local Browser Workspace Migration</h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              {importLocalResult?.error
                ? importLocalResult.error
                : importLocalResult
                  ? `Imported ${importLocalResult.importedCount} project(s), skipped ${importLocalResult.skippedCount} duplicate(s).`
                  : localImportCandidates.filter((c) => !c.alreadyImported).length > 0
                    ? `${localImportCandidates.filter((c) => !c.alreadyImported).length} un-imported local workspace project(s) detected in browser storage.`
                    : 'All local browser workspace projects are synced or no legacy local backups were found.'}
            </p>
          </div>
          {onImportLocalProjects && (
            <button
              type="button"
              disabled={
                isImportingLocal ||
                localImportCandidates.filter((c) => !c.alreadyImported).length === 0
              }
              onClick={() => void onImportLocalProjects()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-xl border border-white/[0.1] bg-[#080817] hover:border-[#8257FF]/45 hover:bg-[#8257FF]/15 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              <HardDriveUpload className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>{isImportingLocal ? 'Importing...' : 'Import Local Projects'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="card-glass-purple p-6 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-bold text-white">Reset Sample Data</h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              Restore initial sample projects, files, schemas, and deployment records in browser storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-xl border border-white/[0.1] bg-[#080817] hover:border-[#8257FF]/45 hover:bg-[#8257FF]/15 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>Reset Demo Data</span>
          </button>
        </div>
      )}
    </div>
  );
}
