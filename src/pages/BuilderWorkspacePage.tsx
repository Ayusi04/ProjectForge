import { useState } from 'react';
import { simulateWorkspacePrompt } from '../services/aiService';
import { triggerPreviewDeployment } from '../services/deploymentService';
import type {
  AIModelId,
  AppRoute,
  ChatAttachment,
  ChatMessage,
  DeploymentRecord,
  Project,
} from '../types';
import { CenterPreviewPanel } from '../components/workspace/CenterPreviewPanel';
import { LeftAIPanel } from '../components/workspace/LeftAIPanel';
import { RightCodePanel } from '../components/workspace/RightCodePanel';
import { WorkspaceTopBar } from '../components/workspace/WorkspaceTopBar';
import { Modal } from '../components/ui/Modal';

interface BuilderWorkspacePageProps {
  project: Project;
  projects: Project[];
  selectedModel: AIModelId;
  onSelectModel: (modelId: AIModelId) => void;
  onSelectProject: (projectId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onUpdateFile: (projectId: string, path: string, content: string) => void;
  onSaveProject: (projectId: string) => void;
  onAppendMessage: (projectId: string, message: ChatMessage) => void;
  onAddDeployment: (record: DeploymentRecord) => void;
}

export function BuilderWorkspacePage({
  project,
  projects,
  selectedModel,
  onSelectModel,
  onSelectProject,
  onNavigate,
  onUpdateFile,
  onSaveProject,
  onAppendMessage,
  onAddDeployment,
}: BuilderWorkspacePageProps) {
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    project.files[0]?.path ?? ''
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [mobileTab, setMobileTab] = useState<'ai' | 'preview' | 'code'>('preview');
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [deployEnv, setDeployEnv] = useState<'Preview' | 'Production'>('Preview');
  const [isDeploying, setIsDeploying] = useState(false);

  const hasUnsavedChanges = project.files.some((f) => f.modified);
  const resolvedFilePath = project.files.some((f) => f.path === selectedFilePath)
    ? selectedFilePath
    : project.files[0]?.path ?? '';

  const handleSendPrompt = async (prompt: string, attachments: ChatAttachment[]) => {
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: 'Just now',
      attachments: attachments.length > 0 ? attachments : undefined,
    };
    onAppendMessage(project.id, userMessage);
    setIsGenerating(true);

    try {
      const result = await simulateWorkspacePrompt({
        project,
        prompt,
        modelId: selectedModel,
        attachments,
      });
      onAppendMessage(project.id, result.assistantMessage);
      if (result.updatedFile) {
        onUpdateFile(project.id, result.updatedFile.path, result.updatedFile.content);
        setSelectedFilePath(result.updatedFile.path);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTriggerDeploy = async () => {
    setIsDeploying(true);
    try {
      const manifest = await triggerPreviewDeployment(project, deployEnv);
      onAddDeployment(manifest);
      setDeployModalOpen(false);
      onNavigate({ name: 'deployments' });
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-[#09090B] text-zinc-100 overflow-hidden">
      <WorkspaceTopBar
        project={project}
        projects={projects}
        selectedModel={selectedModel}
        hasUnsavedChanges={hasUnsavedChanges}
        showPreview={showPreview}
        onBackToDashboard={() => onNavigate({ name: 'dashboard' })}
        onSwitchProject={(id) => {
          onSelectProject(id);
          onNavigate({ name: 'builder', projectId: id });
        }}
        onSaveProject={() => onSaveProject(project.id)}
        onSelectModel={onSelectModel}
        onOpenGitHub={() => onNavigate({ name: 'github' })}
        onOpenDatabase={() => onNavigate({ name: 'database' })}
        onTogglePreview={() => setShowPreview((prev) => !prev)}
        onDeployClick={() => setDeployModalOpen(true)}
      />

      {/* Mobile Panel Switcher */}
      <div className="lg:hidden flex items-center gap-1 p-1.5 bg-[#0C0C0F] border-b border-zinc-800/80 shrink-0">
        {(['ai', 'preview', 'code'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md capitalize ${
              mobileTab === tab ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
            }`}
          >
            {tab === 'ai' ? 'AI Chat' : tab === 'preview' ? 'Preview' : 'Code'}
          </button>
        ))}
      </div>

      {/* Three-Panel Desktop / Tabbed Mobile Workspace */}
      {isFullscreenPreview ? (
        <div className="flex-1 min-h-0">
          <CenterPreviewPanel
            project={project}
            isFullscreen
            onToggleFullscreen={() => setIsFullscreenPreview(false)}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Left AI Panel */}
          <div
            className={`${
              mobileTab === 'ai' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-3 flex-col min-h-0`}
          >
            <LeftAIPanel
              messages={project.messages}
              selectedModel={selectedModel}
              isGenerating={isGenerating}
              onSelectModel={onSelectModel}
              onSendPrompt={handleSendPrompt}
            />
          </div>

          {/* Center Preview Panel */}
          {showPreview && (
            <div
              className={`${
                mobileTab === 'preview' ? 'flex' : 'hidden'
              } lg:flex lg:col-span-5 flex-col min-h-0`}
            >
              <CenterPreviewPanel
                project={project}
                isFullscreen={false}
                onToggleFullscreen={() => setIsFullscreenPreview(true)}
              />
            </div>
          )}

          {/* Right Code Panel */}
          <div
            className={`${mobileTab === 'code' ? 'flex' : 'hidden'} lg:flex ${
              showPreview ? 'lg:col-span-4' : 'lg:col-span-9'
            } flex-col min-h-0`}
          >
            <RightCodePanel
              files={project.files}
              selectedFilePath={resolvedFilePath}
              onSelectFile={setSelectedFilePath}
              onChangeFileContent={(path, content) => onUpdateFile(project.id, path, content)}
            />
          </div>
        </div>
      )}

      {/* Deploy Preview Modal */}
      <Modal
        open={deployModalOpen}
        onClose={() => setDeployModalOpen(false)}
        title={`Stage Deployment · ${project.name}`}
        subtitle="Creates a sandbox deployment manifest and build log entry. Connect a hosting provider to publish live."
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Target Environment
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['Preview', 'Production'] as const).map((env) => (
                <button
                  key={env}
                  type="button"
                  onClick={() => setDeployEnv(env)}
                  className={`py-2.5 px-3 text-xs font-medium rounded-lg border transition-colors ${
                    deployEnv === env
                      ? 'bg-violet-500/15 border-violet-500/60 text-violet-200'
                      : 'bg-[#09090B] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {env}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 text-xs text-zinc-400 space-y-1">
            <div className="flex justify-between">
              <span>Branch</span>
              <span className="font-mono text-zinc-200">{project.branch}</span>
            </div>
            <div className="flex justify-between">
              <span>Tracked Files</span>
              <span className="font-mono text-zinc-200 tabular-nums">{project.files.length}</span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDeployModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-zinc-300 rounded-lg border border-zinc-800 hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeploying}
              onClick={handleTriggerDeploy}
              className="px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 disabled:opacity-50"
            >
              {isDeploying ? 'Staging Manifest...' : 'Create Deployment Manifest'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
