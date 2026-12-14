import {
  ArrowLeft,
  Check,
  Database,
  Eye,
  FolderGit2,
  History,
  Rocket,
  Save,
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
  return (
    <header className="h-14 px-4 bg-[#0C0C0F] border-b border-zinc-800/90 flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
      {/* Left: Back, Project Name & Save Status */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onBackToDashboard}
          aria-label="Back to Dashboard"
          className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <select
          aria-label="Switch active project"
          value={project.id}
          onChange={(e) => onSwitchProject(e.target.value)}
          className="bg-[#111114] border border-zinc-800 text-zinc-100 text-xs font-medium rounded-lg px-2.5 py-1.5 max-w-[200px] truncate focus:outline-none focus:border-violet-500"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onSaveProject}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
            hasUnsavedChanges
              ? 'text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20'
              : 'text-zinc-400 hover:text-zinc-200'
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

      {/* Right: Model Selector & Workspace Module Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <select
          aria-label="Active AI model"
          value={selectedModel}
          onChange={(e) => onSelectModel(e.target.value as AIModelId)}
          className="bg-[#111114] border border-zinc-800 text-zinc-200 text-xs rounded-lg px-2.5 py-1.5 max-w-[200px] focus:outline-none focus:border-violet-500"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.isDefault ? ' (Default)' : !m.configured ? ' (Optional · Not configured)' : ''}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-[#111114] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <History className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="tabular-nums">History ({versionCount})</span>
        </button>

        <button
          type="button"
          onClick={onOpenGitHub}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-[#111114] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <FolderGit2 className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span>GitHub</span>
        </button>

        <button
          type="button"
          onClick={onOpenDatabase}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-[#111114] border border-zinc-800 hover:border-zinc-700 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Database className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span>Database</span>
        </button>

        <button
          type="button"
          onClick={onTogglePreview}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            showPreview
              ? 'text-violet-200 bg-violet-500/15 border-violet-500/40'
              : 'text-zinc-300 bg-[#111114] border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Preview</span>
        </button>

        <button
          type="button"
          onClick={onDeployClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0"
        >
          <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Deploy</span>
        </button>
      </div>
    </header>
  );
}
