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
    <header className="h-14 px-4 bg-[#101010] border-b border-[rgba(255,50,50,0.15)] flex items-center justify-between gap-3 shrink-0 overflow-x-auto select-none relative z-30">
      {/* Left Zone: Back Button, Project Switcher & Save Status */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onBackToDashboard}
          aria-label="Back to Dashboard"
          className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[rgba(255,32,32,0.1)] transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 bg-[#171313] border border-[rgba(255,50,50,0.2)] rounded-lg px-2.5 py-1">
          <Sparkles className="w-3.5 h-3.5 text-[#FF2020] shrink-0" />
          <select
            aria-label="Switch active project"
            value={project.id}
            onChange={(e) => onSwitchProject(e.target.value)}
            className="bg-transparent border-0 text-white text-xs font-bold max-w-[180px] truncate focus:outline-none cursor-pointer"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#171313] text-white">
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
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 border ${
            hasUnsavedChanges
              ? 'text-amber-300 bg-amber-500/15 border-amber-500/40 hover:bg-amber-500/25 shadow-sm'
              : 'text-[#A1A1AA] border-[rgba(255,50,50,0.15)] bg-[#171313] hover:text-white'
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
          className="bg-[#171313] border border-[rgba(255,50,50,0.2)] text-[#A1A1AA] text-xs font-medium rounded-lg px-2.5 py-1.5 max-w-[180px] focus:outline-none focus:border-[#FF2020]"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#171313] text-white">
              {m.name}
              {m.isDefault ? ' (Default)' : !m.configured ? ' (Optional)' : ''}
            </option>
          ))}
        </select>

        {/* Version History */}
        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.4)] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden sm:inline-flex"
        >
          <History className="w-3.5 h-3.5 text-[#FF4D4D]" aria-hidden="true" />
          <span className="tabular-nums">History ({versionCount})</span>
        </button>

        {/* GitHub Shortcut */}
        <button
          type="button"
          onClick={onOpenGitHub}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.4)] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden md:inline-flex"
        >
          <FolderGit2 className="w-3.5 h-3.5 text-[#FF2020]" aria-hidden="true" />
          <span>GitHub</span>
        </button>

        {/* Database Shortcut */}
        <button
          type="button"
          onClick={onOpenDatabase}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.4)] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 hidden md:inline-flex"
        >
          <Database className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          <span>Database</span>
        </button>

        {/* Toggle Live Preview */}
        <button
          type="button"
          onClick={onTogglePreview}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            showPreview
              ? 'text-white bg-[rgba(255,32,32,0.18)] border-[rgba(255,50,50,0.4)] shadow-[0_0_12px_rgba(255,32,32,0.2)]'
              : 'text-[#A1A1AA] bg-[#171313] border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.3)]'
          }`}
        >
          {showPreview ? (
            <Eye className="w-3.5 h-3.5 text-[#FF2020]" aria-hidden="true" />
          ) : (
            <EyeOff className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          )}
          <span>Preview</span>
        </button>

        {/* Share Button */}
        <button
          type="button"
          onClick={handleShareClick}
          title="Copy project share URL"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.4)] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {copiedShare ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-400 font-semibold">Copied!</span>
            </>
          ) : (
            <>
              <Share2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
              <span>Share</span>
            </>
          )}
        </button>

        {/* Deploy Button */}
        <button
          type="button"
          onClick={onDeployClick}
          className="btn-red-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 active:scale-95"
        >
          <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Deploy</span>
        </button>
      </div>
    </header>
  );
}
