import { useState, type FormEvent } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { AI_MODELS } from '../data/mockData';
import type { AIModelId, UserProfile } from '../types';

interface SettingsPageProps {
  user: UserProfile;
  selectedModel: AIModelId;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onSelectModel: (modelId: AIModelId) => void;
  onResetWorkspace: () => void;
}

export function SettingsPage({
  user,
  selectedModel,
  onUpdateUser,
  onSelectModel,
  onResetWorkspace,
}: SettingsPageProps) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onUpdateUser({ name: name.trim() || user.name, role: role.trim() || user.role });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
          Workspace Settings
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Configure your developer profile, default AI model routing, and local preview state.
        </p>
      </div>

      {/* Profile Form */}
      <form
        onSubmit={handleSave}
        className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-5"
      >
        <h2 className="font-display text-base font-semibold text-zinc-100">Developer Profile</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Display Name
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label htmlFor="set-role" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Role
            </label>
            <input
              id="set-role"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div>
          <label htmlFor="set-model" className="block text-xs font-medium text-zinc-300 mb-1.5">
            Default AI Builder Model
          </label>
          <select
            id="set-model"
            value={selectedModel}
            onChange={(e) => onSelectModel(e.target.value as AIModelId)}
            className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-violet-500"
          >
            {AI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {m.provider} ({m.contextWindow})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Preferences saved to workspace</span>
            </span>
          ) : (
            <span className="text-xs text-zinc-500">Signed in as {user.email}</span>
          )}

          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap"
          >
            Save Changes
          </button>
        </div>
      </form>

      {/* Integration Readiness Overview */}
      <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4">
        <h2 className="font-display text-base font-semibold text-zinc-100">
          Backend Integration Readiness
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          All external service modules are isolated under <span className="font-mono text-zinc-300">src/services/</span>.
          No API keys are exposed in frontend bundles.
        </p>

        <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80 text-xs">
          <div className="py-3 flex items-center justify-between">
            <span className="text-zinc-200 font-medium">AI Code Synthesis</span>
            <span className="text-zinc-400">Frontend Sandbox Preview · Ready for server API</span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span className="text-zinc-200 font-medium">Managed Database & Auth</span>
            <span className="text-zinc-400">Local Schema Inspector · Ready for Postgres/Firebase</span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span className="text-zinc-200 font-medium">GitHub Repository Sync</span>
            <span className="text-zinc-400">UI Preview · Ready for GitHub OAuth App</span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span className="text-zinc-200 font-medium">Cloud Deployments</span>
            <span className="text-zinc-400">Manifest & Log Preview · Ready for host webhook</span>
          </div>
        </div>
      </div>

      {/* Reset Local Demo Data */}
      <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-zinc-100">
            Reset Local Sample Data
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Restore initial sample projects, files, schemas, and deployment records in browser storage.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-200 rounded-lg border border-zinc-800 hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Reset Demo Data</span>
        </button>
      </div>
    </div>
  );
}
