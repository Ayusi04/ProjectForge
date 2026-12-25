import { ArrowRight, Code2, FolderKanban, Loader2, MonitorPlay, Plus, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { AiPromptStudio } from '../components/workspace/AiPromptStudio';
import type { AIModelId, AIModelOption, AppRoute, Project, ProjectFramework } from '../types';

interface StudioLaunchPageProps {
  mode: 'ai-builder' | 'code-editor' | 'live-preview' | 'builder';
  projects: Project[];
  models: AIModelOption[];
  selectedModel: AIModelId;
  loading?: boolean;
  error?: string | null;
  errorCode?: string | null;
  requestedProjectId?: string;
  onRetry?: () => void;
  onSelectModel: (modelId: AIModelId) => void;
  onCreateProject: () => void;
  onCreateWithPrompt: (promptText: string, framework: ProjectFramework) => Promise<void> | void;
  onNavigate: (route: AppRoute) => void;
}

export function StudioLaunchPage({
  mode,
  projects,
  models,
  selectedModel,
  loading = false,
  error = null,
  errorCode = null,
  requestedProjectId,
  onRetry,
  onSelectModel,
  onCreateProject,
  onCreateWithPrompt,
  onNavigate,
}: StudioLaunchPageProps) {
  const isForbidden = errorCode === 'PROJECT_FORBIDDEN';
  const isNotFound = errorCode === 'PROJECT_NOT_FOUND' || errorCode === 'INVALID_UUID';

  if (loading) {
    return (
      <div className="max-w-lg mx-auto my-16 p-8 rounded-2xl pf-panel text-center space-y-4">
        <Loader2 className="w-8 h-8 text-[#42B9FF] animate-spin mx-auto" aria-hidden="true" />
        <h1 className="font-display text-lg font-semibold text-white">
          Loading Project Workspace...
        </h1>
        <p className="text-xs text-[#A9B5DC]">
          Hydrating files, AI conversation history, and settings from Supabase.
        </p>
      </div>
    );
  }

  if (mode === 'ai-builder' && !error) {
    return (
      <div className="max-w-6xl mx-auto space-y-8 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              AI Builder
            </h1>
            <p className="text-sm text-[#A9B5DC] mt-1 max-w-2xl">
              Describe your application to generate a complete cloud workspace, or jump back into
              an existing project&apos;s AI assistant.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#DDE7FF] rounded-xl bg-[#040714]/82 border border-[#6EA8FF]/28 hover:border-[#42B9FF]/55 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>Blank Project</span>
          </button>
        </div>

        <AiPromptStudio
          models={models}
          selectedModel={selectedModel}
          onSelectModel={onSelectModel}
          onCreateProject={onCreateProject}
          onCreateWithPrompt={onCreateWithPrompt}
        />

        {projects.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Continue in an Existing Project
              </h2>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'projects' })}
                className="text-xs font-semibold text-[#42B9FF] hover:text-white transition-colors"
              >
                View all ({projects.length})
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onNavigate({ name: 'ai-builder', projectId: p.id })}
                  className="card-glass-purple p-4 rounded-2xl text-left group flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate group-hover:text-[#42B9FF] transition-colors">
                      {p.name}
                    </div>
                    <div className="text-xs text-[#A9B5DC] truncate mt-0.5">
                      {p.framework} · {p.status}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#A9B5DC] group-hover:text-[#42B9FF] shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  const meta =
    mode === 'code-editor'
      ? {
          icon: Code2,
          title: 'Code Editor',
          subtitle: 'Select a project to open the file explorer, Monaco editor, and cloud terminal.',
        }
      : mode === 'live-preview'
        ? {
            icon: MonitorPlay,
            title: 'Live Preview',
            subtitle: 'Select a project to preview it responsively or launch it in a new tab.',
          }
        : mode === 'ai-builder'
          ? {
              icon: Sparkles,
              title: 'AI Builder',
              subtitle: 'Select or create a project to launch the AI assistant.',
            }
          : {
              icon: FolderKanban,
              title: 'Project Workspace',
              subtitle: 'Select or create a project to launch the full IDE workspace.',
            };

  const Icon = isForbidden ? ShieldAlert : meta.icon;

  return (
    <div className="max-w-3xl mx-auto my-8 space-y-6 relative z-10">
      <div className="pf-panel rounded-2xl p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#8257FF]/15 border border-[#42B9FF]/35 flex items-center justify-center mx-auto text-[#42B9FF]">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-white">
          {error
            ? isForbidden
              ? 'Project Access Denied'
              : isNotFound
                ? 'Project Not Found'
                : `Unable to Open ${meta.title}`
            : meta.title}
        </h1>
        <p className="text-xs sm:text-sm text-[#A9B5DC] max-w-md mx-auto leading-relaxed">
          {error || meta.subtitle}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {requestedProjectId && error && !isForbidden && !isNotFound && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#42B9FF]/16 border border-[#42B9FF]/45 text-white hover:bg-[#42B9FF]/26 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCreateProject}
            className="btn-purple-gradient inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Project</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'projects' })}
            className="px-4 py-2 text-xs font-medium rounded-xl bg-[#040714] border border-[#6EA8FF]/22 text-[#A9B5DC] hover:text-white hover:border-[#42B9FF]/45 transition-colors"
          >
            Browse My Projects
          </button>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#DDE7FF]">
            Choose a project to open in {meta.title}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {projects.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  if (mode === 'code-editor') onNavigate({ name: 'code-editor', projectId: p.id });
                  else if (mode === 'live-preview') onNavigate({ name: 'live-preview', projectId: p.id });
                  else if (mode === 'ai-builder') onNavigate({ name: 'ai-builder', projectId: p.id });
                  else onNavigate({ name: 'builder', projectId: p.id });
                }}
                className="card-glass-purple p-4 rounded-xl text-left flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate group-hover:text-[#42B9FF]">
                    {p.name}
                  </div>
                  <div className="text-xs text-[#A9B5DC] truncate">{p.framework}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#A9B5DC] group-hover:text-[#42B9FF] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
