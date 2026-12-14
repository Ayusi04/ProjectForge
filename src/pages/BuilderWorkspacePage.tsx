import { useRef, useState } from 'react';
import { streamWorkspacePrompt } from '../services/aiService';
import { triggerPreviewDeployment } from '../services/deploymentService';
import { formatTimestampNow } from '../services/fileService';
import type {
  AIModelId,
  AIModelOption,
  AppRoute,
  ChatAttachment,
  ChatMessage,
  DeploymentRecord,
  Project,
} from '../types';
import { CenterPreviewPanel } from '../components/workspace/CenterPreviewPanel';
import { LeftAIPanel } from '../components/workspace/LeftAIPanel';
import { RightCodePanel } from '../components/workspace/RightCodePanel';
import { VersionHistoryModal } from '../components/workspace/VersionHistoryModal';
import { WorkspaceTopBar } from '../components/workspace/WorkspaceTopBar';
import { Modal } from '../components/ui/Modal';

interface BuilderWorkspacePageProps {
  project: Project;
  projects: Project[];
  models: AIModelOption[];
  selectedModel: AIModelId;
  onSelectModel: (modelId: AIModelId) => void;
  onSelectProject: (projectId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onCreateFile: (projectId: string, path: string) => void;
  onCreateFolder: (projectId: string, folderPath: string) => void;
  onRenameFile: (projectId: string, oldPath: string, newPath: string) => void;
  onDeleteFile: (projectId: string, path: string) => void;
  onUpdateFile: (projectId: string, path: string, content: string) => void;
  onSaveFile: (projectId: string, path: string) => void;
  onSaveProject: (projectId: string) => void;
  onAppendMessage: (projectId: string, message: ChatMessage) => void;
  onUpdateMessage: (
    projectId: string,
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => void;
  onRemoveMessagesFrom: (projectId: string, messageId: string) => void;
  onClearMessages: (projectId: string) => void;
  onApplyChanges: (projectId: string, messageId: string) => void;
  onRejectChanges: (projectId: string, messageId: string) => void;
  onSaveSnapshot: (projectId: string, label?: string) => void;
  onRestoreVersion: (projectId: string, versionId: string) => void;
  onAddDeployment: (record: DeploymentRecord) => void;
}

export function BuilderWorkspacePage({
  project,
  projects,
  models,
  selectedModel,
  onSelectModel,
  onSelectProject,
  onNavigate,
  onCreateFile,
  onCreateFolder,
  onRenameFile,
  onDeleteFile,
  onUpdateFile,
  onSaveFile,
  onSaveProject,
  onAppendMessage,
  onUpdateMessage,
  onRemoveMessagesFrom,
  onClearMessages,
  onApplyChanges,
  onRejectChanges,
  onSaveSnapshot,
  onRestoreVersion,
  onAddDeployment,
}: BuilderWorkspacePageProps) {
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    project.files[0]?.path ?? ''
  );
  const [aiMode, setAiMode] = useState<'edit' | 'scaffold'>('edit');
  const [isStreaming, setIsStreaming] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [mobileTab, setMobileTab] = useState<'ai' | 'preview' | 'code'>('preview');
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [deployEnv, setDeployEnv] = useState<'Preview' | 'Production'>('Preview');
  const [isDeploying, setIsDeploying] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);

  const abortControllerRef = useRef<AbortController | null>(null);

  const hasUnsavedChanges = project.files.some((f) => f.modified);
  const resolvedFilePath = project.files.some((f) => f.path === selectedFilePath)
    ? selectedFilePath
    : project.files[0]?.path ?? '';

  const runPromptStream = async (
    promptText: string,
    attachments: ChatAttachment[],
    historyOverride?: ChatMessage[]
  ) => {
    const userMessage: ChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      content: promptText,
      timestamp: formatTimestampNow(),
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    const assistantId = `msg_a_${Date.now() + 1}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      modelId: selectedModel,
      content: '',
      timestamp: formatTimestampNow(),
      isStreaming: true,
    };

    const baseHistory = historyOverride ?? project.messages;
    if (!historyOverride) {
      onAppendMessage(project.id, userMessage);
    }
    onAppendMessage(project.id, assistantPlaceholder);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);

    try {
      const result = await streamWorkspacePrompt({
        project,
        prompt: promptText,
        modelId: selectedModel,
        mode: aiMode,
        history: baseHistory,
        signal: controller.signal,
        onChunk: (visibleText, isWritingFiles) => {
          onUpdateMessage(project.id, assistantId, (prev) => ({
            ...prev,
            content: isWritingFiles
              ? `${visibleText}\n\nSynthesizing structured file changes...`.trim()
              : visibleText,
          }));
        },
      });

      if (result.error) {
        onUpdateMessage(project.id, assistantId, (prev) => ({
          ...prev,
          isStreaming: false,
          error: result.error!.message,
          errorCode: result.error!.code,
          envVarHint: result.error!.envVar,
        }));
      } else {
        onUpdateMessage(project.id, assistantId, (prev) => ({
          ...prev,
          isStreaming: false,
          content: result.displayContent || prev.content || 'Response stopped.',
          pendingChanges: result.pendingChanges,
        }));

        // In Scaffold mode, automatically apply newly generated project files & refresh preview
        if (result.pendingChanges && aiMode === 'scaffold') {
          onApplyChanges(project.id, assistantId);
          const firstUpsert = result.pendingChanges.operations.find((op) => op.action === 'upsert');
          if (firstUpsert) setSelectedFilePath(firstUpsert.path);
          setPreviewRevision((r) => r + 1);
        }
      }
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      onUpdateMessage(project.id, assistantId, (prev) => ({
        ...prev,
        isStreaming: false,
        content: isAbort ? prev.content || 'Generation stopped.' : prev.content,
        error: isAbort
          ? undefined
          : err instanceof Error
            ? err.message
            : 'Failed to stream AI response.',
      }));
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const handleRegenerateMessage = (assistantMessageId: string) => {
    if (isStreaming) return;
    const idx = project.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;

    // Find preceding user message
    let userMsgIndex = idx - 1;
    while (userMsgIndex >= 0 && project.messages[userMsgIndex].role !== 'user') {
      userMsgIndex--;
    }
    if (userMsgIndex < 0) return;

    const userMsg = project.messages[userMsgIndex];
    const priorHistory = project.messages.slice(0, userMsgIndex);
    onRemoveMessagesFrom(project.id, assistantMessageId);
    runPromptStream(userMsg.content, userMsg.attachments ?? [], priorHistory);
  };

  const handleApplyChanges = (messageId: string) => {
    const targetMsg = project.messages.find((m) => m.id === messageId);
    onApplyChanges(project.id, messageId);
    const firstUpsert = targetMsg?.pendingChanges?.operations.find((op) => op.action === 'upsert');
    if (firstUpsert) setSelectedFilePath(firstUpsert.path);
    setPreviewRevision((r) => r + 1);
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
        models={models}
        selectedModel={selectedModel}
        hasUnsavedChanges={hasUnsavedChanges}
        showPreview={showPreview}
        versionCount={project.versions.length}
        onBackToDashboard={() => onNavigate({ name: 'dashboard' })}
        onSwitchProject={(id) => {
          onSelectProject(id);
          onNavigate({ name: 'builder', projectId: id });
        }}
        onSaveProject={() => {
          onSaveProject(project.id);
          setPreviewRevision((r) => r + 1);
        }}
        onSelectModel={onSelectModel}
        onOpenHistory={() => setHistoryModalOpen(true)}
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
            previewRevision={previewRevision}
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
              models={models}
              selectedModel={selectedModel}
              aiMode={aiMode}
              isStreaming={isStreaming}
              onSelectModel={onSelectModel}
              onChangeAiMode={setAiMode}
              onSendPrompt={(prompt, atts) => runPromptStream(prompt, atts)}
              onStopGeneration={handleStopGeneration}
              onRegenerateMessage={handleRegenerateMessage}
              onClearConversation={() => onClearMessages(project.id)}
              onApplyChanges={handleApplyChanges}
              onRejectChanges={(msgId) => onRejectChanges(project.id, msgId)}
            />
          </div>

          {/* Center Preview Panel */}
          {showPreview && (
            <div
              className={`${
                mobileTab === 'preview' ? 'flex' : 'hidden'
              } lg:flex lg:col-span-4 flex-col min-h-0`}
            >
              <CenterPreviewPanel
                project={project}
                previewRevision={previewRevision}
                isFullscreen={false}
                onToggleFullscreen={() => setIsFullscreenPreview(true)}
              />
            </div>
          )}

          {/* Right Code Panel */}
          <div
            className={`${mobileTab === 'code' ? 'flex' : 'hidden'} lg:flex ${
              showPreview ? 'lg:col-span-5' : 'lg:col-span-9'
            } flex-col min-h-0`}
          >
            <RightCodePanel
              files={project.files}
              folders={project.folders}
              selectedFilePath={resolvedFilePath}
              onSelectFile={setSelectedFilePath}
              onChangeFileContent={(path, content) => onUpdateFile(project.id, path, content)}
              onSaveFile={(path) => {
                onSaveFile(project.id, path);
                setPreviewRevision((r) => r + 1);
              }}
              onCreateFile={(path) => onCreateFile(project.id, path)}
              onCreateFolder={(folderPath) => onCreateFolder(project.id, folderPath)}
              onRenameFile={(oldPath, newPath) => onRenameFile(project.id, oldPath, newPath)}
              onDeleteFile={(path) => onDeleteFile(project.id, path)}
            />
          </div>
        </div>
      )}

      {/* Version History Modal */}
      <VersionHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        versions={project.versions}
        onSaveSnapshot={(label) => onSaveSnapshot(project.id, label)}
        onRestoreVersion={(verId) => {
          onRestoreVersion(project.id, verId);
          setPreviewRevision((r) => r + 1);
        }}
      />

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
