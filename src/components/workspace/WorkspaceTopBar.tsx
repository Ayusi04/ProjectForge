import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Database,
  Eye,
  EyeOff,
  FolderGit2,
  History,
  Rocket,
  Save,
  Share2,
  Sparkles,
} from 'lucide-react';
import type { AIModelId, AIModelOption, Project } from '../../types';

interface WorkspaceTopBarProps {
  project: Project;
  projects: Project[];
  models: AIModelOption[];
  selectedModel: AIModelId;
  hasUnsavedChanges: boolean;
  showPreview: boolean;
  versionCount: number;
  onBackToDashboard: () => void;
  onSwitchProject: (projectId: string) => void;
  onSaveProject: () => void;
  onSelectModel: (modelId: AIModelId) => void;
  onOpenHistory: () => void;
  onOpenGitHub: () => void;
  onOpenDatabase: () => void;
  onTogglePreview: () => void;
  onDeployClick: () => void;
}

export function WorkspaceTopBar({
  project,
  projects,
  models,
  selectedModel,
  hasUnsavedChanges,
  showPreview,
  versionCount,
  onBackToDashboard,
  onSwitchProject,
  onSaveProject,
  onSelectModel,
  onOpenHistory,
  onOpenGitHub,
  onOpenDatabase,
  onTogglePreview,
  onDeployClick,
}: WorkspaceTopBarProps) {
  const [copiedShare, setCopiedShare] = useState(false);

  const handleShareClick = () => {
    const url = project.previewUrl || window.location.href;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  return (
    <header className="h-14 px-4 bg-[#111114] border-b border-zinc-800/80 flex items-center justify-between gap-3 shrink-0 overflow-x-auto select-none">
      {/* Left Zone: Back Button, Project Switcher & Save Status */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onBackToDashboard}
          aria-label="Back to Dashboard"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 bg-[#18181B] border border-zinc-800/80 rounded-lg px-2.5 py-1">
          <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />
          <select
            aria-label="Switch active project"
            value={project.id}
            onChange={(e) => onSwitchProject(e.target.value)}
            className="bg-transparent border-0 text-zinc-100 text-xs font-semibold max-w-[180px] truncate focus:outline-none cursor-pointer"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#18181B] text-zinc-100">
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Save Status Button */}
        <button
          type="button"
          onClick={onSaveProject}
          title={hasUnsavedChanges ? 'Save workspace changes (Cmd+S)' : 'All workspace files saved'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 border ${
            hasUnsavedChanges
              ? 'text-amber-300 bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/20 shadow-sm'
              : 'text-zinc-400 border-zinc-800/80 bg-[#18181B] hover:text-zinc-200'
          }`}
        >
          {hasUnsavedChanges ? (
            <>
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Changes</span>
            </>
          ) : (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Saved</span>
            </>
          )}
        </button>
      </div>

      {/* Right Zone: AI Model, Git/DB/History, Preview Toggle, Share, Deploy */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Model Selector */}
        <select
          aria-label="Active AI model"
          value={selectedModel}
          onChange={(e) => onSelectModel(e.target.value as AIModelId)}
          className="bg-[#18181B] border border-zinc-800 text-zinc-200 text-xs rounded-lg px-2.5 py-1.5 max-w-[180px] focus:outline-none focus:border-violet-500"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#18181B] text-zinc-200">
              {m.name}
              {m.isDefault ? ' (Default)' : !m.configured ? ' (Optional)' : ''}
            </option>
          ))}
        </select>

        {/* Version History */}
        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0 hidden sm:inline-flex"
        >
          <History className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="tabular-nums">History ({versionCount})</span>
        </button>

        {/* GitHub Shortcut */}
        <button
          type="button"
          onClick={onOpenGitHub}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0 hidden md:inline-flex"
        >
          <FolderGit2 className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span>GitHub</span>
        </button>

        {/* Database Shortcut */}
        <button
          type="button"
          onClick={onOpenDatabase}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0 hidden md:inline-flex"
        >
          <Database className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span>Database</span>
        </button>

        {/* Toggle Live Preview */}
        <button
          type="button"
          onClick={onTogglePreview}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            showPreview
              ? 'text-violet-200 bg-violet-500/15 border-violet-500/40 shadow-sm'
              : 'text-zinc-300 bg-[#18181B] border-zinc-800 hover:border-zinc-700'
          }`}
        >
          {showPreview ? (
            <Eye className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
          ) : (
            <EyeOff className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          )}
          <span>Preview</span>
        </button>

        {/* Share Button */}
        <button
          type="button"
          onClick={handleShareClick}
          title="Copy project share URL"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {copiedShare ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-400">Copied!</span>
            </>
          ) : (
            <>
              <Share2 className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>Share</span>
            </>
          )}
        </button>

        {/* Deploy Button */}
        <button
          type="button"
          onClick={onDeployClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 shadow-md shadow-violet-900/30 transition-all whitespace-nowrap shrink-0 active:scale-95"
        >
          <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Deploy</span>
        </button>
      </div>
    </header>
  );
}
