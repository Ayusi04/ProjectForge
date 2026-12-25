import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Database,
  Eye,
  EyeOff,
  FolderGit2,
  History,
  Loader2,
  Rocket,
  Save,
  Settings2,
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
  isSaving?: boolean;
  saveError?: string | null;
  showPreview: boolean;
  versionCount: number;
  onBackToDashboard: () => void;
  onSwitchProject: (projectId: string) => void;
  onSaveProject: () => void;
  onSelectModel: (modelId: AIModelId) => void;
  onOpenHistory: () => void;
  onOpenProjectSettings?: () => void;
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
  isSaving = false,
  saveError = null,
  showPreview,
  versionCount,
  onBackToDashboard,
  onSwitchProject,
  onSaveProject,
  onSelectModel,
  onOpenHistory,
  onOpenProjectSettings,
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
    <header className="h-14 px-4 bg-[#050919]/95 border-b border-[#6EA8FF]/18 flex items-center justify-between gap-3 shrink-0 overflow-x-auto select-none relative z-30 shadow-[0_6px_24px_-12px_rgba(2,5,16,0.9)]">
      {/* Left Zone: Back Button, Project Switcher & Save Status */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onBackToDashboard}
          aria-label="Back to Dashboard"
          className="p-1.5 rounded-lg text-[#A9B5DC] hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 bg-[#080E24] border border-[#42B9FF]/32 rounded-lg px-2.5 py-1">
          <Sparkles className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
          <select
            aria-label="Switch active project"
            value={project.id}
            onChange={(e) => onSwitchProject(e.target.value)}
            className="bg-transparent border-0 text-white text-xs font-semibold max-w-[180px] truncate focus:outline-none cursor-pointer"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#17102B] text-white">
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Save Status Button */}
        <button
          type="button"
          onClick={onSaveProject}
          disabled={isSaving}
          title={
            saveError
              ? saveError
              : isSaving
                ? 'Syncing workspace changes...'
                : hasUnsavedChanges
                  ? 'Save workspace changes (Cmd+S)'
                  : 'All workspace files saved'
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 border ${
            saveError
              ? 'text-[#EDE9FE] bg-[#8257FF]/20 border-[#C4B5FD]/45'
              : hasUnsavedChanges
                ? 'text-[#42B9FF] bg-[#42B9FF]/15 border-[#42B9FF]/40 hover:bg-[#42B9FF]/25 shadow-sm'
                : 'text-[#DDD6FE] border-white/[0.08] bg-[#080817] hover:text-white hover:border-[#8257FF]/35'
          }`}
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#42B9FF]" aria-hidden="true" />
              <span>Saving...</span>
            </>
          ) : hasUnsavedChanges ? (
            <>
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Changes</span>
            </>
          ) : (
            <>
              <Check className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>Saved</span>
            </>
          )}
        </button>
      </div>

      {/* Right Zone */}
      <div className="flex items-center gap-2 shrink-0">
        <select
          aria-label="Active AI model"
          value={selectedModel}
          onChange={(e) => onSelectModel(e.target.value as AIModelId)}
          className="bg-[#080817] border border-white/[0.1] text-[#DDD6FE] text-xs font-medium rounded-lg px-2.5 py-1.5 max-w-[180px] focus:outline-none focus:border-[#8257FF]"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#17102B] text-white">
              {m.name}
              {m.isDefault ? ' (Default)' : !m.configured ? ' (Optional)' : ''}
            </option>
          ))}
        </select>

        {onOpenProjectSettings && (
          <button
            type="button"
            onClick={onOpenProjectSettings}
            title="Project settings & build configuration"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#080817] border border-white/[0.08] hover:border-[#8257FF]/45 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden sm:inline-flex"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#C4B5FD]" aria-hidden="true" />
            <span>Settings</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#080817] border border-white/[0.08] hover:border-[#8257FF]/45 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden sm:inline-flex"
        >
          <History className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
          <span className="tabular-nums">History ({versionCount})</span>
        </button>

        <button
          type="button"
          onClick={onOpenGitHub}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#080817] border border-white/[0.08] hover:border-[#42B9FF]/45 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden md:inline-flex"
        >
          <FolderGit2 className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
          <span>GitHub</span>
        </button>

        <button
          type="button"
          onClick={onOpenDatabase}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#080817] border border-white/[0.08] hover:border-[#42B9FF]/40 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden md:inline-flex"
        >
          <Database className="w-3.5 h-3.5 text-[#C4B5FD]" aria-hidden="true" />
          <span>Database</span>
        </button>

        <button
          type="button"
          onClick={onTogglePreview}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            showPreview
              ? 'text-white bg-[#8257FF]/20 border-[#8257FF]/45 shadow-[0_0_16px_rgba(130,87,255,0.25)]'
              : 'text-[#DDD6FE] bg-[#080817] border-white/[0.08] hover:border-[#42B9FF]/40'
          }`}
        >
          {showPreview ? (
            <Eye className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
          ) : (
            <EyeOff className="w-3.5 h-3.5 text-[#B6A8D9]" aria-hidden="true" />
          )}
          <span>Preview</span>
        </button>

        <button
          type="button"
          onClick={handleShareClick}
          title="Copy project share URL"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#080817] border border-white/[0.08] hover:border-[#8257FF]/45 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {copiedShare ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span className="text-[#42B9FF] font-semibold">Copied!</span>
            </>
          ) : (
            <>
              <Share2 className="w-3.5 h-3.5 text-[#B6A8D9]" aria-hidden="true" />
              <span>Share</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onDeployClick}
          className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Deploy</span>
        </button>
      </div>
    </header>
  );
}
