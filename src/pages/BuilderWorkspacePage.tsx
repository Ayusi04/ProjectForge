import { useEffect, useRef, useState } from 'react';
import { streamWorkspacePrompt } from '../services/aiService';
import {
  fetchCloudWorkspace,
  startCloudDevServerRequest,
  startCloudWorkspaceRequest,
  stopCloudWorkspaceRequest,
  streamCloudCommand,
  syncFilesToCloudWorkspace,
} from '../services/cloudExecutionService';
import { triggerPreviewDeployment } from '../services/deploymentService';
import { formatTimestampNow } from '../services/fileService';
import type {
  AIModelId,
  AIModelOption,
  AppRoute,
  ChatAttachment,
  ChatMessage,
  CloudProviderId,
  CloudProviderInfo,
  CloudWorkspaceSession,
  CloudWorkspaceStatus,
  DeploymentRecord,
  Project,
} from '../types';
import { CenterPreviewPanel } from '../components/workspace/CenterPreviewPanel';
import { CloudRuntimeBar } from '../components/workspace/CloudRuntimeBar';
import { LeftAIPanel } from '../components/workspace/LeftAIPanel';
import { RightCodePanel } from '../components/workspace/RightCodePanel';
import { TerminalPanel, type TerminalLogEntry } from '../components/workspace/TerminalPanel';
import { VersionHistoryModal } from '../components/workspace/VersionHistoryModal';
import { WorkspaceTopBar } from '../components/workspace/WorkspaceTopBar';
import { Modal } from '../components/ui/Modal';

interface BuilderWorkspacePageProps {
  project: Project;
  projects: Project[];
  models: AIModelOption[];
  cloudProviders: CloudProviderInfo[];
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
  cloudProviders,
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

  // Cloud Execution & Terminal State (optional unless E2B/Daytona is configured)
  const cloudConfigured = cloudProviders.some((p) => p.configured);
  const [cloudProvider, setCloudProvider] = useState<CloudProviderId>('e2b');
  const [cloudSession, setCloudSession] = useState<CloudWorkspaceSession | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudWorkspaceStatus>('stopped');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [isExecutingCmd, setIsExecutingCmd] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<TerminalLogEntry[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetchCloudWorkspace(project.id).then((session) => {
      if (!active) return;
      if (session && session.status === 'running') {
        setCloudSession(session);
        setCloudStatus('running');
        setCloudProvider(session.providerId);
      } else {
        setCloudSession(null);
        setCloudStatus('stopped');
      }
      setCloudError(null);
    });
    return () => {
      active = false;
    };
  }, [project.id]);

  const appendTerminalLog = (stream: TerminalLogEntry['stream'], text: string) => {
    setTerminalLogs((prev) => [
      ...prev,
      { id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, stream, text },
    ]);
  };

  const hasUnsavedChanges = project.files.some((f) => f.modified);
  const resolvedFilePath = project.files.some((f) => f.path === selectedFilePath)
    ? selectedFilePath
    : project.files[0]?.path ?? '';

  const handleStartCloudWorkspace = async () => {
    setCloudError(null);
    setCloudStatus('starting');
    setTerminalOpen(true);
    appendTerminalLog('system', `Starting ${cloudProvider.toUpperCase()} isolated container for ${project.name}...`);

    const result = await startCloudWorkspaceRequest(project, cloudProvider);
    if (!result.ok || !result.workspace) {
      setCloudStatus('error');
      const msg = result.error || 'Failed to start cloud container.';
      setCloudError(msg);
      appendTerminalLog('stderr', msg);
      return;
    }

    setCloudSession(result.workspace);
    setCloudStatus('running');
    appendTerminalLog(
      'system',
      `Container ${result.workspace.sandboxId} running. Synced ${project.files.length} workspace files.`
    );
  };

  const handleStopCloudWorkspace = async () => {
    appendTerminalLog('system', 'Stopping cloud container...');
    await stopCloudWorkspaceRequest(project.id);
    setCloudSession(null);
    setCloudStatus('stopped');
    setCloudError(null);
    appendTerminalLog('system', 'Cloud container stopped.');
  };

  const handleRestartCloudWorkspace = async () => {
    await handleStopCloudWorkspace();
    await handleStartCloudWorkspace();
  };

  const handleRunTerminalCommand = async (command: string) => {
    setTerminalOpen(true);
    appendTerminalLog('input', command);
    setIsExecutingCmd(true);
    if (command.startsWith('npm install') || command.startsWith('npm i')) {
      setCloudStatus((prev) => (prev === 'running' ? 'installing' : prev));
    }

    try {
      const res = await streamCloudCommand({
        projectId: project.id,
        command,
        onLog: (stream, line) => appendTerminalLog(stream, line),
      });
      if (res.error) {
        appendTerminalLog('stderr', res.error);
        if (
          res.code === 'CLOUD_PROVIDER_NOT_CONFIGURED' ||
          res.code === 'MISSING_CLOUD_CREDENTIALS'
        ) {
          setCloudError(res.error);
        }
      } else {
        appendTerminalLog('system', `Process exited with code ${res.exitCode}`);
      }
    } finally {
      setIsExecutingCmd(false);
      setCloudStatus((prev) => (prev === 'installing' ? 'running' : prev));
    }
  };

  const handleInstallDeps = async () => {
    await handleRunTerminalCommand('npm install');
  };

  const handleStartDevServer = async () => {
    setTerminalOpen(true);
    appendTerminalLog('system', `Starting ${project.framework} dev server inside container...`);
    setIsExecutingCmd(true);
    try {
      const res = await startCloudDevServerRequest({
        projectId: project.id,
        framework: project.framework,
        onLog: (stream, line) => appendTerminalLog(stream, line),
      });
      if (res.error) {
        appendTerminalLog('stderr', res.error);
        setCloudError(res.error);
      } else if (res.previewUrl) {
        setCloudSession((prev) => (prev ? { ...prev, previewUrl: res.previewUrl! } : prev));
        appendTerminalLog('system', `Preview URL active: ${res.previewUrl}`);
      }
    } finally {
      setIsExecutingCmd(false);
    }
  };

  const syncIfCloudRunning = async () => {
    if (cloudStatus === 'running') {
      const res = await syncFilesToCloudWorkspace(project.id, project.files);
      if (res.ok) {
        appendTerminalLog('system', 'Synced saved files to cloud container.');
      }
    }
  };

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

  const handleRegenerateMessage = (assistantMessageId: string) => {
    if (isStreaming) return;
    const idx = project.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;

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
    syncIfCloudRunning();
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
          syncIfCloudRunning();
        }}
        onSelectModel={onSelectModel}
        onOpenHistory={() => setHistoryModalOpen(true)}
        onOpenGitHub={() => onNavigate({ name: 'github' })}
        onOpenDatabase={() => onNavigate({ name: 'database' })}
        onTogglePreview={() => setShowPreview((prev) => !prev)}
        onDeployClick={() => setDeployModalOpen(true)}
      />

      <CloudRuntimeBar
        providers={cloudProviders}
        selectedProvider={cloudProvider}
        session={cloudSession}
        status={cloudStatus}
        errorMessage={cloudError}
        terminalOpen={terminalOpen}
        onSelectProvider={(id) => {
          setCloudProvider(id);
          setCloudError(null);
        }}
        onStartWorkspace={handleStartCloudWorkspace}
        onStopWorkspace={handleStopCloudWorkspace}
        onRestartWorkspace={handleRestartCloudWorkspace}
        onInstallDeps={handleInstallDeps}
        onStartDevServer={handleStartDevServer}
        onToggleTerminal={() => setTerminalOpen((prev) => !prev)}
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

      {/* Main Three-Panel Workspace + Collapsible xterm.js Terminal */}
      {isFullscreenPreview ? (
        <div className="flex-1 min-h-0">
          <CenterPreviewPanel
            project={project}
            previewRevision={previewRevision}
            cloudSession={cloudSession}
            cloudStatus={cloudStatus}
            cloudConfigured={cloudConfigured}
            isFullscreen
            onToggleFullscreen={() => setIsFullscreenPreview(false)}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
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
                onStopGeneration={() => abortControllerRef.current?.abort()}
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
                  cloudSession={cloudSession}
                  cloudStatus={cloudStatus}
                  cloudConfigured={cloudConfigured}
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
                  syncIfCloudRunning();
                }}
                onCreateFile={(path) => onCreateFile(project.id, path)}
                onCreateFolder={(folderPath) => onCreateFolder(project.id, folderPath)}
                onRenameFile={(oldPath, newPath) => onRenameFile(project.id, oldPath, newPath)}
                onDeleteFile={(path) => onDeleteFile(project.id, path)}
              />
            </div>
          </div>

          {terminalOpen && (
            <TerminalPanel
              logs={terminalLogs}
              workspaceStatus={cloudStatus}
              isExecuting={isExecutingCmd}
              onRunCommand={handleRunTerminalCommand}
              onClearLogs={() => setTerminalLogs([])}
              onRestartWorkspace={handleRestartCloudWorkspace}
              onClose={() => setTerminalOpen(false)}
            />
          )}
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
          syncIfCloudRunning();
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
