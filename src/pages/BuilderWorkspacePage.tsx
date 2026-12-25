import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  isServerUuid,
  streamWorkspacePrompt,
  stripAttachmentContent,
} from '../services/aiService';
import {
  fetchCloudWorkspace,
  startCloudDevServerRequest,
  startCloudWorkspaceRequest,
  stopCloudWorkspaceRequest,
  streamCloudCommand,
  syncFilesToCloudWorkspace,
} from '../services/cloudExecutionService';
import { formatTimestampNow } from '../services/fileService';
import {
  computeWorkspaceSyncDiff,
  fetchGitHubAuthStatus,
  fetchGitHubRepos,
  pullRepoBranchSnapshot,
  pushProjectToGitHub,
} from '../services/githubService';
import type {
  AIMode,
  AIModelId,
  AIModelOption,
  AppRoute,
  ChatAttachment,
  ChatMessage,
  CloudProviderId,
  CloudProviderInfo,
  CloudWorkspaceSession,
  CloudWorkspaceStatus,
  ComposerAttachment,
  DeploymentRecord,
  GitDiffItem,
  GitHubAuthStatus,
  GitHubRepo,
  PendingChangeSet,
  Project,
  ProjectFramework,
  ProjectGitHubLink,
  ProjectSettingsConfig,
  RemoteGitHubFile,
} from '../types';
import { GitHubConnectModal } from '../components/github/GitHubConnectModal';
import { GitSyncReviewModal } from '../components/github/GitSyncReviewModal';
import { CenterPreviewPanel } from '../components/workspace/CenterPreviewPanel';
import { CloudRuntimeBar } from '../components/workspace/CloudRuntimeBar';
import { LeftAIPanel } from '../components/workspace/LeftAIPanel';
import { RightCodePanel } from '../components/workspace/RightCodePanel';
import { TerminalPanel, type TerminalLogEntry } from '../components/workspace/TerminalPanel';
import { VersionHistoryModal } from '../components/workspace/VersionHistoryModal';
import { WorkspaceTopBar } from '../components/workspace/WorkspaceTopBar';
import { AiPromptStudio } from '../components/workspace/AiPromptStudio';
import {
  AlertTriangle,
  Clock,
  Code2,
  Columns3,
  History,
  MonitorPlay,
  Plus,
  Save,
  Sparkles,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';
import { DeleteProjectModal } from '../components/ui/ProjectActionsModals';
import { Modal } from '../components/ui/Modal';

export type StudioViewMode = 'workspace' | 'ai-builder' | 'code-editor' | 'live-preview';

interface BuilderWorkspacePageProps {
  project: Project;
  projects: Project[];
  models: AIModelOption[];
  cloudProviders: CloudProviderInfo[];
  selectedModel: AIModelId;
  viewMode?: StudioViewMode;
  initialTerminalOpen?: boolean;
  focusPanel?: 'ai' | 'code' | 'preview' | 'terminal';
  isSaving?: boolean;
  saveError?: string | null;
  onDismissSaveError?: () => void;
  onSelectModel: (modelId: AIModelId) => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject?: () => void;
  onCreateWithPrompt?: (promptText: string, framework: ProjectFramework) => Promise<void> | void;
  onNavigate: (route: AppRoute) => void;
  onCreateFile: (projectId: string, path: string) => void;
  onCreateFolder: (projectId: string, folderPath: string) => void;
  onRenameFolder?: (projectId: string, oldFolderPath: string, newFolderPath: string) => Promise<{ ok: boolean; error?: string }> | void;
  onDeleteFolder?: (projectId: string, folderPath: string, deleteFiles?: boolean) => Promise<{ ok: boolean; error?: string }> | void;
  onRenameFile: (projectId: string, oldPath: string, newPath: string) => void;
  onDeleteFile: (projectId: string, path: string) => void;
  onUpdateFile: (projectId: string, path: string, content: string) => void;
  onSaveFile: (projectId: string, path: string) => void;
  onSaveProject: (projectId: string) => void;
  onUpdateProject?: (
    projectId: string,
    patch: Partial<{ name: string; description: string; framework: ProjectFramework }>
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteProject?: (projectId: string) => Promise<{ ok: boolean; error?: string }>;
  onSaveProjectSettings?: (
    projectId: string,
    settings: Partial<ProjectSettingsConfig>
  ) => Promise<{ ok: boolean; error?: string }>;
  onAppendMessage: (
    projectId: string,
    message: ChatMessage,
    options?: { syncToServer?: boolean }
  ) => void;
  onUpdateMessage: (
    projectId: string,
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => void;
  onReconcileAiTurn: (
    projectId: string,
    params: {
      tempUserId?: string;
      tempAssistantId: string;
      serverUserId?: string;
      serverAssistantId?: string;
      assistantPatch: Partial<ChatMessage>;
    }
  ) => void;
  onReconcileAbortedTurn?: (
    projectId: string,
    params: {
      tempUserId: string;
      tempAssistantId: string;
      promptContent: string;
      hadPartialOutput: boolean;
      knownServerIds: string[];
    }
  ) => Promise<{ reconciled: boolean; serverUserId?: string; serverAssistantId?: string }>;
  onCancelAbortedReconciliation?: (projectId?: string) => void;
  onRemoveMessagesFrom: (
    projectId: string,
    messageId: string
  ) => Promise<{ ok: boolean; deletedCount?: number; error?: string }>;
  onClearMessages: (
    projectId: string
  ) => Promise<{ ok: boolean; deletedCount?: number; error?: string }>;
  onApplyChanges: (
    projectId: string,
    messageId: string,
    pendingChangesOverride?: PendingChangeSet
  ) => Promise<{ ok: boolean; changedPaths?: string[]; error?: string }>;
  onRejectChanges: (
    projectId: string,
    messageId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveSnapshot: (projectId: string, label?: string) => Promise<{ ok: boolean; error?: string } | void> | void;
  onRestoreVersion: (projectId: string, versionId: string) => Promise<{ ok: boolean; error?: string } | void> | void;
  onAddDeployment: (
    record:
      | DeploymentRecord
      | {
          projectId: string;
          projectName?: string;
          environment: 'Production' | 'Preview';
          branch?: string;
          mode?: 'vercel' | 'sandbox';
        }
  ) => Promise<{ ok: boolean; deployment?: DeploymentRecord; error?: string }> | void;
  onLinkProjectToRepo: (projectId: string, link: ProjectGitHubLink | undefined) => void;
  onMarkProjectGitSynced: (
    projectId: string,
    info: { commitSha: string; branch: string; syncedFileShas: Record<string, string> }
  ) => void;
}

export function BuilderWorkspacePage({
  project,
  projects,
  models,
  cloudProviders,
  selectedModel,
  viewMode = 'workspace',
  initialTerminalOpen = false,
  focusPanel,
  isSaving = false,
  saveError = null,
  onDismissSaveError,
  onSelectModel,
  onSelectProject,
  onCreateProject,
  onCreateWithPrompt,
  onNavigate,
  onCreateFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onRenameFile,
  onDeleteFile,
  onUpdateFile,
  onSaveFile,
  onSaveProject,
  onUpdateProject,
  onDeleteProject,
  onSaveProjectSettings,
  onAppendMessage,
  onUpdateMessage,
  onReconcileAiTurn,
  onReconcileAbortedTurn,
  onCancelAbortedReconciliation,
  onRemoveMessagesFrom,
  onClearMessages,
  onApplyChanges,
  onRejectChanges,
  onSaveSnapshot,
  onRestoreVersion,
  onAddDeployment,
  onLinkProjectToRepo,
  onMarkProjectGitSynced,
}: BuilderWorkspacePageProps) {
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    project.files[0]?.path ?? ''
  );
  const [aiMode, setAiMode] = useState<AIMode>('edit');
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [mobileTab, setMobileTab] = useState<'ai' | 'preview' | 'code'>('preview');
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [newPromptModalOpen, setNewPromptModalOpen] = useState(false);
  const [settingsName, setSettingsName] = useState(project.name);
  const [settingsDesc, setSettingsDesc] = useState(project.description);
  const [settingsFramework, setSettingsFramework] = useState<ProjectFramework>(project.framework);
  const [settingsModel, setSettingsModel] = useState<AIModelId>(
    project.settings?.defaultModelId || selectedModel
  );
  const [settingsTemp, setSettingsTemp] = useState<number>(
    project.settings?.aiTemperature ?? 0.3
  );
  const [settingsSystemPrompt, setSettingsSystemPrompt] = useState<string>(
    project.settings?.customSystemPrompt ?? ''
  );
  const [settingsBuildCmd, setSettingsBuildCmd] = useState<string>(
    project.settings?.buildCommand || 'npm run build'
  );
  const [settingsOutputDir, setSettingsOutputDir] = useState<string>(
    project.settings?.outputDirectory || 'dist'
  );
  const [settingsEditorFont, setSettingsEditorFont] = useState<string>(
    project.settings?.editorPreferences?.editorFont || 'JetBrains Mono'
  );
  const [settingsTabSize, setSettingsTabSize] = useState<number>(
    typeof project.settings?.editorPreferences?.tabSize === 'number'
      ? project.settings.editorPreferences.tabSize
      : 2
  );
  const [savingProjectSettings, setSavingProjectSettings] = useState(false);
  const [projectSettingsError, setProjectSettingsError] = useState<string | null>(null);
  const [deployEnv, setDeployEnv] = useState<'Preview' | 'Production'>('Preview');
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);

  // Resizable panel layout state (desktop)
  const [aiWidthPct, setAiWidthPct] = useState(25);
  const [previewWidthPct, setPreviewWidthPct] = useState(34);
  const [terminalHeightPx, setTerminalHeightPx] = useState(240);
  const [activeResizer, setActiveResizer] = useState<'ai' | 'preview' | 'terminal' | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  // Cloud Execution & Terminal State
  const cloudConfigured = cloudProviders.some((p) => p.configured);
  const [cloudProvider, setCloudProvider] = useState<CloudProviderId>('e2b');
  const [cloudSession, setCloudSession] = useState<CloudWorkspaceSession | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudWorkspaceStatus>('stopped');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(
    Boolean(initialTerminalOpen || focusPanel === 'terminal')
  );
  const [isExecutingCmd, setIsExecutingCmd] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<TerminalLogEntry[]>([]);

  // GitHub AI Commit & Push Workflow State
  const [githubAuth, setGithubAuth] = useState<GitHubAuthStatus>({
    configured: false,
    clientIdConfigured: false,
    clientSecretConfigured: false,
    connected: false,
    user: null,
    callbackUrl: `${window.location.origin}/auth/callback`,
  });
  const [githubConnectOpen, setGithubConnectOpen] = useState(false);
  const [quickLinkOpen, setQuickLinkOpen] = useState(false);
  const [availableRepos, setAvailableRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState('');
  const [selectedLinkBranch, setSelectedLinkBranch] = useState('main');
  const [pendingCommitSummary, setPendingCommitSummary] = useState('');
  const [syncReviewOpen, setSyncReviewOpen] = useState(false);
  const [syncDiffs, setSyncDiffs] = useState<GitDiffItem[]>([]);
  const [syncRemoteSha, setSyncRemoteSha] = useState<string | undefined>(undefined);
  const [syncRemoteFiles, setSyncRemoteFiles] = useState<RemoteGitHubFile[]>([]);
  const [syncSubmitting, setSyncSubmitting] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [gitNotice, setGitNotice] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const streamSeqRef = useRef(0);
  const abortReasonRef = useRef<'user' | 'project-switch' | null>(null);
  const activeProjectIdRef = useRef(project.id);
  activeProjectIdRef.current = project.id;

  useEffect(() => {
    if (initialTerminalOpen) {
      setTerminalOpen(true);
    }
  }, [initialTerminalOpen]);

  useEffect(() => {
    if (!focusPanel) return;
    if (focusPanel === 'ai') {
      setMobileTab('ai');
    } else if (focusPanel === 'code') {
      setMobileTab('code');
    } else if (focusPanel === 'preview') {
      setShowPreview(true);
      setMobileTab('preview');
    } else if (focusPanel === 'terminal') {
      setTerminalOpen(true);
    }
  }, [focusPanel]);

  useEffect(() => {
    if (!activeResizer) return;
    const handlePointerMove = (e: PointerEvent) => {
      if (activeResizer === 'terminal') {
        const nextHeight = Math.min(440, Math.max(150, window.innerHeight - e.clientY));
        setTerminalHeightPx(nextHeight);
        return;
      }
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;

      if (activeResizer === 'ai') {
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        const maxAi = showPreview ? Math.max(20, 75 - previewWidthPct) : 45;
        setAiWidthPct(Math.min(maxAi, Math.max(18, pct)));
      } else if (activeResizer === 'preview') {
        const pct = ((rect.right - e.clientX) / rect.width) * 100;
        const maxPrev = Math.max(24, 75 - aiWidthPct);
        setPreviewWidthPct(Math.min(maxPrev, Math.max(22, pct)));
      }
    };

    const handlePointerUp = () => setActiveResizer(null);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [activeResizer, aiWidthPct, previewWidthPct, showPreview]);

  useEffect(() => {
    let active = true;
    fetchGitHubAuthStatus().then((status) => {
      if (active) setGithubAuth(status);
    });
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

  useEffect(() => {
    setSettingsName(project.name);
    setSettingsDesc(project.description);
    setSettingsFramework(project.framework);
    setSettingsModel(project.settings?.defaultModelId || selectedModel);
    setSettingsTemp(project.settings?.aiTemperature ?? 0.3);
    setSettingsSystemPrompt(project.settings?.customSystemPrompt ?? '');
    setSettingsBuildCmd(project.settings?.buildCommand || 'npm run build');
    setSettingsOutputDir(project.settings?.outputDirectory || 'dist');
    setSettingsEditorFont(project.settings?.editorPreferences?.editorFont || 'JetBrains Mono');
    setSettingsTabSize(
      typeof project.settings?.editorPreferences?.tabSize === 'number'
        ? project.settings.editorPreferences.tabSize
        : 2
    );
    setProjectSettingsError(null);
  }, [project.id, project.name, project.description, project.framework, project.settings, selectedModel]);

  useEffect(() => {
    const currentProjectId = project.id;
    setChatError(null);
    return () => {
      if (abortControllerRef.current) {
        abortReasonRef.current = 'project-switch';
        abortControllerRef.current.abort();
      }
      onCancelAbortedReconciliation?.(currentProjectId);
    };
  }, [project.id, onCancelAbortedReconciliation]);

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
    attachments: ComposerAttachment[],
    historyOverride?: ChatMessage[],
    displayAttachmentsOverride?: ChatAttachment[]
  ) => {
    const targetProjectId = project.id;
    const streamSeq = ++streamSeqRef.current;
    abortReasonRef.current = null;
    onCancelAbortedReconciliation?.(targetProjectId);
    setChatError(null);

    const sanitizedDisplayAttachments =
      displayAttachmentsOverride ??
      (attachments.length > 0 ? stripAttachmentContent(attachments) : undefined);

    const userMessage: ChatMessage = {
      id: `msg_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: promptText,
      timestamp: formatTimestampNow(),
      mode: aiMode,
      attachments: sanitizedDisplayAttachments,
    };

    const activeModelInfo = models.find((m) => m.id === selectedModel);
    const assistantId = `msg_a_${Date.now() + 1}_${Math.random().toString(36).slice(2, 6)}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      providerId: activeModelInfo?.provider,
      modelId: selectedModel,
      mode: aiMode,
      content: '',
      timestamp: formatTimestampNow(),
      isStreaming: true,
    };

    const baseHistory = historyOverride ?? project.messages;
    const knownServerIds = baseHistory
      .filter((m) => isServerUuid(m.id))
      .map((m) => m.id);
    onAppendMessage(targetProjectId, userMessage);
    onAppendMessage(targetProjectId, assistantPlaceholder);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);

    let receivedPartialOutput = false;

    try {
      const result = await streamWorkspacePrompt({
        project,
        prompt: promptText,
        modelId: selectedModel,
        mode: aiMode,
        activeFilePath: resolvedFilePath || null,
        attachments,
        history: baseHistory,
        signal: controller.signal,
        onChunk: (visibleText, isWritingFiles) => {
          if (controller.signal.aborted || streamSeqRef.current !== streamSeq) {
            return;
          }
          if (visibleText.trim().length > 0) {
            receivedPartialOutput = true;
          }
          onUpdateMessage(targetProjectId, assistantId, (prev) => ({
            ...prev,
            content:
              isWritingFiles && aiMode !== 'ask'
                ? `${visibleText}\n\nSynthesizing structured file changes...`.trim()
                : visibleText,
          }));
        },
      });

      const finalAssistantId = result.assistantMessageId ?? assistantId;

      if (result.error) {
        const retryAfterSeconds = result.error.retryAfterSeconds;
        onReconcileAiTurn(targetProjectId, {
          tempUserId: userMessage.id,
          tempAssistantId: assistantId,
          serverUserId: result.userMessageId,
          serverAssistantId: result.assistantMessageId,
          assistantPatch: {
            isStreaming: false,
            providerId: activeModelInfo?.provider,
            mode: aiMode,
            content: result.displayContent || '',
            error: result.error.message,
            errorCode: result.error.code,
            envVarHint: result.error.envVar,
            retryable: result.error.retryable ?? false,
            retryAfterSeconds,
            rateLimitResetAt:
              typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0
                ? Date.now() + retryAfterSeconds * 1000
                : undefined,
          },
        });
      } else {
        const nextPendingChanges =
          aiMode === 'ask' || result.aborted ? undefined : result.pendingChanges;

        onReconcileAiTurn(targetProjectId, {
          tempUserId: userMessage.id,
          tempAssistantId: assistantId,
          serverUserId: result.userMessageId,
          serverAssistantId: result.assistantMessageId,
          assistantPatch: {
            isStreaming: false,
            providerId: activeModelInfo?.provider,
            mode: aiMode,
            aborted: Boolean(result.aborted),
            errorCode: result.aborted ? 'STREAM_ABORTED' : undefined,
            usage: result.usage,
            content:
              result.displayContent ||
              (result.aborted ? 'Generation stopped.' : 'Response completed.'),
            pendingChanges: nextPendingChanges,
          },
        });

        // If the stream ended as aborted without server UUIDs, reconcile against authoritative history
        if (
          result.aborted &&
          (!result.userMessageId || !result.assistantMessageId) &&
          abortReasonRef.current !== 'project-switch' &&
          activeProjectIdRef.current === targetProjectId &&
          streamSeqRef.current === streamSeq
        ) {
          void onReconcileAbortedTurn?.(targetProjectId, {
            tempUserId: userMessage.id,
            tempAssistantId: assistantId,
            promptContent: promptText,
            hadPartialOutput: receivedPartialOutput || Boolean(result.displayContent?.trim()),
            knownServerIds,
          });
        }

        if (result.rejectedOperationPaths && result.rejectedOperationPaths.length > 0) {
          setChatError(
            `Blocked unsafe file path(s) proposed by AI: ${result.rejectedOperationPaths.join(', ')}`
          );
        }

        if (nextPendingChanges && aiMode === 'scaffold' && !result.aborted) {
          const applyRes = await onApplyChanges(
            targetProjectId,
            finalAssistantId,
            nextPendingChanges
          );
          if (!applyRes.ok) {
            setChatError(applyRes.error || 'Failed to auto-apply scaffold changes.');
          } else {
            const firstUpsert = nextPendingChanges.operations.find((op) => op.action === 'upsert');
            if (firstUpsert) setSelectedFilePath(firstUpsert.path);
            setPreviewRevision((r) => r + 1);
            void syncIfCloudRunning();
          }
        }
      }
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError') ||
        controller.signal.aborted;
      onUpdateMessage(targetProjectId, assistantId, (prev) => ({
        ...prev,
        isStreaming: false,
        aborted: isAbort ? true : prev.aborted,
        errorCode: isAbort ? 'STREAM_ABORTED' : prev.errorCode,
        content: isAbort ? prev.content || 'Generation stopped.' : prev.content,
        error: isAbort
          ? undefined
          : err instanceof Error
            ? err.message
            : 'Failed to stream AI response.',
        retryable: !isAbort,
      }));

      // Reconcile user-initiated client aborts with server history so persisted UUIDs replace
      // temporary IDs without blocking UI interactivity or crossing project boundaries.
      if (
        isAbort &&
        abortReasonRef.current !== 'project-switch' &&
        activeProjectIdRef.current === targetProjectId &&
        streamSeqRef.current === streamSeq
      ) {
        void onReconcileAbortedTurn?.(targetProjectId, {
          tempUserId: userMessage.id,
          tempAssistantId: assistantId,
          promptContent: promptText,
          hadPartialOutput: receivedPartialOutput,
          knownServerIds,
        });
      }
    } finally {
      if (streamSeqRef.current === streamSeq) {
        abortControllerRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleRegenerateMessage = async (assistantMessageId: string) => {
    if (isStreaming || isClearingHistory) return;
    const idx = project.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;

    let userMsgIndex = idx - 1;
    while (userMsgIndex >= 0 && project.messages[userMsgIndex].role !== 'user') {
      userMsgIndex--;
    }
    if (userMsgIndex < 0) return;

    const userMsg = project.messages[userMsgIndex];
    const priorHistory = project.messages.slice(0, userMsgIndex);

    setChatError(null);
    const removeRes = await onRemoveMessagesFrom(project.id, userMsg.id);
    if (!removeRes.ok) {
      setChatError(
        removeRes.error || 'Failed to truncate previous turn on the server before regenerating.'
      );
      return;
    }

    await runPromptStream(userMsg.content, [], priorHistory, userMsg.attachments);
  };

  const handleClearConversation = async () => {
    if (isStreaming || isClearingHistory) return { ok: false, error: 'Cannot clear while streaming.' };
    setIsClearingHistory(true);
    setChatError(null);
    try {
      const res = await onClearMessages(project.id);
      if (!res.ok) {
        setChatError(res.error || 'Failed to clear conversation history.');
      }
      return res;
    } finally {
      setIsClearingHistory(false);
    }
  };

  const handleApplyChanges = async (messageId: string) => {
    setChatError(null);
    const targetMsg = project.messages.find((m) => m.id === messageId);
    const res = await onApplyChanges(project.id, messageId, targetMsg?.pendingChanges);
    if (!res.ok) {
      setChatError(res.error || 'Failed to apply proposed changes.');
      return;
    }
    const firstUpsert = targetMsg?.pendingChanges?.operations.find((op) => op.action === 'upsert');
    if (firstUpsert) setSelectedFilePath(firstUpsert.path);
    setPreviewRevision((r) => r + 1);
    void syncIfCloudRunning();
  };

  const handleRejectChanges = async (messageId: string) => {
    setChatError(null);
    const res = await onRejectChanges(project.id, messageId);
    if (!res.ok) {
      setChatError(res.error || 'Failed to reject proposed changes.');
    }
  };

  const handleTriggerDeploy = async () => {
    setIsDeploying(true);
    setDeployError(null);
    try {
      const res = await onAddDeployment({
        projectId: project.id,
        projectName: project.name,
        environment: deployEnv,
        branch: project.branch,
      });
      if (res && !res.ok) {
        setDeployError(res.error || 'Deployment failed. Check your plan limits or provider configuration.');
        return;
      }
      setDeployModalOpen(false);
      onNavigate({ name: 'deployments' });
    } catch (err) {
      setDeployError(err instanceof Error ? err.message : 'Failed to trigger deployment.');
    } finally {
      setIsDeploying(false);
    }
  };

  const preparePushDiffForLink = async (link: ProjectGitHubLink, summary: string) => {
    setSyncError(null);
    setPendingCommitSummary(summary);
    const snap = await pullRepoBranchSnapshot(link.owner, link.repo, link.branch);

    if (!snap.ok || !snap.data) {
      setSyncRemoteSha(undefined);
      setSyncRemoteFiles([]);
      setSyncDiffs(
        project.files.map((f) => ({
          path: f.path,
          status: 'added',
          localContent: f.content,
        }))
      );
      if (snap.code !== 'GITHUB_NOT_FOUND' && !snap.error?.toLowerCase().includes('empty')) {
        setSyncError(snap.error || 'Could not fetch remote branch state for diff comparison.');
      }
    } else {
      setSyncRemoteSha(snap.data.commitSha);
      setSyncRemoteFiles(snap.data.files);
      setSyncDiffs(
        computeWorkspaceSyncDiff({
          localFiles: project.files,
          remoteFiles: snap.data.files,
          lastSyncedShas: link.syncedFileShas,
        })
      );
    }
    setSyncReviewOpen(true);
  };

  const openQuickRepoLinker = async (summary: string) => {
    setPendingCommitSummary(summary);
    setSyncError(null);
    setQuickLinkOpen(true);
    setLoadingRepos(true);
    const res = await fetchGitHubRepos();
    setLoadingRepos(false);
    if (res.ok && res.data) {
      setAvailableRepos(res.data.repos);
      if (res.data.repos.length > 0) {
        const first = res.data.repos[0];
        setSelectedRepoFullName(first.fullName);
        setSelectedLinkBranch(first.defaultBranch || 'main');
      }
    } else {
      setSyncError(res.error || 'Failed to load repositories from GitHub.');
    }
  };

  const handleAiCommitAndPush = async (msg: ChatMessage) => {
    const summary = msg.pendingChanges?.summary
      ? `feat(ai): ${msg.pendingChanges.summary}`
      : 'feat(ai): apply AI workspace updates';
    setPendingCommitSummary(summary);

    const status = await fetchGitHubAuthStatus();
    setGithubAuth(status);

    if (!status.connected) {
      setGithubConnectOpen(true);
      return;
    }

    if (!project.githubLink) {
      await openQuickRepoLinker(summary);
      return;
    }

    await preparePushDiffForLink(project.githubLink, summary);
  };

  const handleConfirmQuickLink = async () => {
    const chosen = availableRepos.find((r) => r.fullName === selectedRepoFullName);
    if (!chosen) return;
    const [parsedOwner, parsedName] = chosen.fullName.split('/');
    const link: ProjectGitHubLink = {
      owner: chosen.owner || parsedOwner || '',
      repo: chosen.name || parsedName || '',
      fullName: chosen.fullName,
      branch: selectedLinkBranch.trim() || chosen.defaultBranch || 'main',
      syncedFileShas: {},
    };
    onLinkProjectToRepo(project.id, link);
    setQuickLinkOpen(false);
    await preparePushDiffForLink(link, pendingCommitSummary);
  };

  const handleConfirmBuilderPush = async ({
    commitMessage,
    resolvedDiffs,
    approvedDestructive,
  }: {
    commitMessage: string;
    resolvedDiffs: GitDiffItem[];
    approvedDestructive: boolean;
  }) => {
    if (!project.githubLink) return;
    setSyncSubmitting(true);
    setSyncError(null);

    try {
      const remoteMap = new Map(syncRemoteFiles.map((f) => [f.path, f.content]));
      const finalFileMap = new Map<string, string>();
      for (const f of project.files) {
        finalFileMap.set(f.path, f.content);
      }

      const deletedPaths: string[] = [];
      for (const item of resolvedDiffs) {
        if (item.status === 'deleted') {
          deletedPaths.push(item.path);
          finalFileMap.delete(item.path);
        } else if (item.status === 'conflict' && item.resolution === 'remote') {
          const remoteVal = remoteMap.get(item.path);
          if (remoteVal !== undefined) finalFileMap.set(item.path, remoteVal);
        }
      }

      const filesToPush = Array.from(finalFileMap.entries()).map(([filePath, content]) => ({
        path: filePath,
        content,
      }));

      const res = await pushProjectToGitHub({
        owner: project.githubLink.owner,
        repo: project.githubLink.repo,
        branch: project.githubLink.branch,
        commitMessage,
        files: filesToPush,
        deletedPaths,
        expectedParentSha: syncRemoteSha,
        approvedDestructive,
      });

      if (!res.ok || !res.data) {
        setSyncError(res.error || 'Failed to push commit to GitHub.');
        return;
      }

      onMarkProjectGitSynced(project.id, {
        commitSha: res.data.commitSha,
        branch: project.githubLink.branch,
        syncedFileShas: res.data.syncedFileShas,
      });
      setSyncReviewOpen(false);
      setGitNotice(
        `Pushed commit ${res.data.shortSha} to ${project.githubLink.fullName} (${project.githubLink.branch})`
      );
      window.setTimeout(() => setGitNotice(null), 5000);
    } finally {
      setSyncSubmitting(false);
    }
  };

  const handleSwitchStudioProject = (nextId: string) => {
    onSelectProject(nextId);
    if (viewMode === 'ai-builder') {
      onNavigate({ name: 'ai-builder', projectId: nextId });
    } else if (viewMode === 'code-editor') {
      onNavigate({ name: 'code-editor', projectId: nextId, showTerminal: terminalOpen || undefined });
    } else if (viewMode === 'live-preview') {
      onNavigate({ name: 'live-preview', projectId: nextId });
    } else {
      onNavigate({ name: 'builder', projectId: nextId });
    }
  };

  const userPromptHistory = project.messages
    .filter((m) => m.role === 'user')
    .slice()
    .reverse();

  const studioModeHeader =
    viewMode !== 'workspace' ? (
      <div className="px-4 md:px-6 py-3 border-b border-[#6EA8FF]/16 bg-[#060B1F]/92 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8257FF]/28 to-[#42B9FF]/22 border border-[#42B9FF]/35 flex items-center justify-center shrink-0">
            {viewMode === 'ai-builder' ? (
              <Sparkles className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
            ) : viewMode === 'code-editor' ? (
              <Code2 className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
            ) : (
              <MonitorPlay className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              {viewMode === 'ai-builder'
                ? 'AI Studio'
                : viewMode === 'code-editor'
                  ? 'Code Lab'
                  : 'Preview Station'}
            </h1>
            <p className="text-[11px] text-[#A9B5DC] truncate">
              {viewMode === 'ai-builder'
                ? 'Prompt-driven generation, streaming AI assistant, and snapshot history.'
                : viewMode === 'code-editor'
                  ? 'File explorer, Monaco editor, tabs, and cloud terminal.'
                  : 'Responsive sandbox and cloud preview with one-click new tab launch.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Active workspace project"
            value={project.id}
            onChange={(e) => handleSwitchStudioProject(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#040714] border border-[#6EA8FF]/25 text-xs text-white focus:outline-none focus:border-[#42B9FF] max-w-[190px]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {viewMode === 'ai-builder' && (
            <>
              {onCreateWithPrompt && (
                <button
                  type="button"
                  onClick={() => setNewPromptModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#8257FF]/20 border border-[#8257FF]/45 text-white hover:bg-[#8257FF]/32 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New App Prompt</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0A122E] border border-[#6EA8FF]/22 text-[#A9B5DC] hover:text-white hover:border-[#42B9FF]/45 transition-colors whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Versions ({project.versions.length})</span>
              </button>
            </>
          )}

          {viewMode === 'code-editor' && (
            <>
              <button
                type="button"
                onClick={() => {
                  onSaveProject(project.id);
                  setPreviewRevision((r) => r + 1);
                  syncIfCloudRunning();
                }}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#42B9FF]/16 border border-[#42B9FF]/45 text-white hover:bg-[#42B9FF]/26 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSaving ? 'Saving...' : hasUnsavedChanges ? 'Save Changes' : 'Saved'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTerminalOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  terminalOpen
                    ? 'bg-[#8257FF]/22 border-[#8257FF]/50 text-white'
                    : 'bg-[#0A122E] border-[#6EA8FF]/22 text-[#A9B5DC] hover:text-white'
                }`}
              >
                <TerminalIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Terminal</span>
              </button>
            </>
          )}

          {viewMode !== 'code-editor' && (
            <button
              type="button"
              onClick={() => onNavigate({ name: 'code-editor', projectId: project.id })}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0A122E] border border-[#6EA8FF]/22 text-[#A9B5DC] hover:text-white hover:border-[#42B9FF]/45 transition-colors whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Code</span>
            </button>
          )}

          {viewMode !== 'live-preview' && (
            <button
              type="button"
              onClick={() => onNavigate({ name: 'live-preview', projectId: project.id })}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0A122E] border border-[#6EA8FF]/22 text-[#A9B5DC] hover:text-white hover:border-[#42B9FF]/45 transition-colors whitespace-nowrap"
            >
              <MonitorPlay className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate({ name: 'builder', projectId: project.id })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0A122E] border border-[#6EA8FF]/28 text-[#DDE7FF] hover:text-white hover:border-[#42B9FF]/55 transition-colors whitespace-nowrap"
          >
            <Columns3 className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>Full IDE</span>
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div className={`h-full flex flex-col bg-[#040714]/88 text-white overflow-hidden relative ${activeResizer ? 'select-none' : ''}`}>
      {viewMode === 'workspace' ? (
        <WorkspaceTopBar
          project={project}
          projects={projects}
          models={models}
          selectedModel={selectedModel}
          hasUnsavedChanges={hasUnsavedChanges}
          isSaving={isSaving}
          saveError={saveError}
          showPreview={showPreview}
          versionCount={project.versions.length}
          onBackToDashboard={() => onNavigate({ name: 'dashboard' })}
          onSwitchProject={handleSwitchStudioProject}
          onSaveProject={() => {
            onSaveProject(project.id);
            setPreviewRevision((r) => r + 1);
            syncIfCloudRunning();
          }}
          onSelectModel={onSelectModel}
          onOpenHistory={() => setHistoryModalOpen(true)}
          onOpenProjectSettings={() => setProjectSettingsOpen(true)}
          onOpenGitHub={() => onNavigate({ name: 'github' })}
          onOpenDatabase={() => onNavigate({ name: 'database' })}
          onTogglePreview={() => setShowPreview((prev) => !prev)}
          onDeployClick={() => setDeployModalOpen(true)}
        />
      ) : (
        studioModeHeader
      )}

      {saveError && (
        <div
          role="alert"
          className="px-4 py-2 bg-[#211638] border-b border-[#C4B5FD]/35 text-xs text-[#EDE9FE] flex items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" aria-hidden="true" />
            <span className="truncate">{saveError}</span>
          </div>
          {onDismissSaveError && (
            <button
              type="button"
              onClick={onDismissSaveError}
              aria-label="Dismiss save error"
              className="p-1 rounded-md text-[#B6A8D9] hover:text-white hover:bg-white/[0.06] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {(viewMode === 'workspace' || viewMode === 'code-editor') && (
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
      )}

      {/* Mobile Panel Switcher (Full IDE mode only) */}
      {viewMode === 'workspace' && (
        <div className="lg:hidden flex items-center gap-1 p-1.5 bg-[#060B1F] border-b border-[#6EA8FF]/16 shrink-0">
        {(['ai', 'code', 'preview'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`relative flex-1 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
              mobileTab === tab ? 'text-white' : 'text-[#A9B5DC] hover:text-white'
            }`}
          >
            {mobileTab === tab && (
              <motion.span
                layoutId="pf-mobile-cockpit-tab"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-[#42B9FF]/18 border border-[#42B9FF]/45"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">
              {tab === 'ai' ? 'AI Chat' : tab === 'preview' ? 'Preview' : 'Code'}
            </span>
          </button>
        ))}
        </div>
      )}

      {/* Main Content Area by Dedicated View Mode */}
      {isFullscreenPreview || viewMode === 'live-preview' ? (
        <div className="flex-1 min-h-0">
          <CenterPreviewPanel
            project={project}
            previewRevision={previewRevision}
            cloudSession={cloudSession}
            cloudStatus={cloudStatus}
            cloudConfigured={cloudConfigured}
            isFullscreen={isFullscreenPreview}
            onToggleFullscreen={() => setIsFullscreenPreview((prev) => !prev)}
          />
        </div>
      ) : viewMode === 'ai-builder' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          <div className="lg:col-span-8 flex flex-col min-h-0 min-w-0 border-r border-[#6EA8FF]/16">
            <LeftAIPanel
              projectName={project.name}
              messages={project.messages}
              models={models}
              selectedModel={selectedModel}
              aiMode={aiMode}
              activeFilePath={resolvedFilePath || null}
              isStreaming={isStreaming}
              isClearingHistory={isClearingHistory}
              chatError={chatError}
              onDismissChatError={() => setChatError(null)}
              onSelectModel={onSelectModel}
              onChangeAiMode={setAiMode}
              onSendPrompt={(prompt, atts) => void runPromptStream(prompt, atts)}
              onStopGeneration={() => {
                abortReasonRef.current = 'user';
                abortControllerRef.current?.abort();
              }}
              onRegenerateMessage={(msgId) => void handleRegenerateMessage(msgId)}
              onRetryMessage={(msgId) => void handleRegenerateMessage(msgId)}
              onClearConversation={handleClearConversation}
              onApplyChanges={(msgId) => void handleApplyChanges(msgId)}
              onRejectChanges={(msgId) => void handleRejectChanges(msgId)}
              linkedRepoLabel={
                project.githubLink
                  ? `${project.githubLink.fullName} · ${project.githubLink.branch}`
                  : undefined
              }
              onPushAppliedChanges={handleAiCommitAndPush}
              onOpenPricing={() => onNavigate({ name: 'pricing' })}
            />
          </div>
          <aside className="hidden lg:flex lg:col-span-4 flex-col min-h-0 bg-[#050919]/90 overflow-y-auto p-5 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
                  <span>Generation History</span>
                </h2>
                <span className="text-[11px] font-mono text-[#A9B5DC] tabular-nums">
                  {userPromptHistory.length} prompts
                </span>
              </div>
              {userPromptHistory.length === 0 ? (
                <div className="rounded-xl bg-[#0A122E]/65 border border-[#6EA8FF]/14 p-4 text-xs text-[#A9B5DC]">
                  Prompts you send to the AI assistant will appear here for quick reference.
                </div>
              ) : (
                <div className="space-y-2">
                  {userPromptHistory.slice(0, 10).map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-xl bg-[#0A122E]/70 border border-[#6EA8FF]/14 p-3 space-y-1"
                    >
                      <p className="text-xs text-[#E8EEFF] line-clamp-2 leading-relaxed">
                        {msg.content}
                      </p>
                      <div className="text-[10px] font-mono text-[#A9B5DC]">
                        {msg.timestamp}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-[#6EA8FF]/14">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-[#8257FF]" aria-hidden="true" />
                  <span>Saved Snapshots</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(true)}
                  className="text-[11px] font-semibold text-[#42B9FF] hover:text-white transition-colors"
                >
                  Manage
                </button>
              </div>
              {project.versions.length === 0 ? (
                <div className="rounded-xl bg-[#0A122E]/65 border border-[#6EA8FF]/14 p-4 text-xs text-[#A9B5DC]">
                  No version snapshots saved yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {project.versions.slice(0, 5).map((ver) => (
                    <div
                      key={ver.id}
                      className="rounded-xl bg-[#0A122E]/70 border border-[#6EA8FF]/14 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{ver.label}</div>
                        <div className="text-[10px] font-mono text-[#A9B5DC]">{ver.createdAt}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHistoryModalOpen(true)}
                        className="text-[11px] text-[#42B9FF] hover:text-white shrink-0"
                      >
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {onCreateWithPrompt && (
              <div className="pt-3 border-t border-[#6EA8FF]/14 space-y-2.5">
                <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#42B9FF]" aria-hidden="true" />
                  <span>Start Another App</span>
                </h2>
                <p className="text-xs text-[#A9B5DC] leading-relaxed">
                  Launch a brand-new full-stack project directly from a natural-language prompt.
                </p>
                <button
                  type="button"
                  onClick={() => setNewPromptModalOpen(true)}
                  className="btn-purple-gradient w-full py-2 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Prompt Studio</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      ) : viewMode === 'code-editor' ? (
        <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
          {activeResizer && <div className="fixed inset-0 z-50 cursor-row-resize" />}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <RightCodePanel
              files={project.files}
              folders={project.folders}
              selectedFilePath={resolvedFilePath}
              editorPreferences={project.settings?.editorPreferences}
              onSelectFile={setSelectedFilePath}
              onChangeFileContent={(path, content) => onUpdateFile(project.id, path, content)}
              onSaveFile={(path) => {
                onSaveFile(project.id, path);
                setPreviewRevision((r) => r + 1);
                syncIfCloudRunning();
              }}
              onCreateFile={(path) => onCreateFile(project.id, path)}
              onCreateFolder={(folderPath) => onCreateFolder(project.id, folderPath)}
              onRenameFolder={
                onRenameFolder
                  ? (oldFolderPath, newFolderPath) =>
                      void onRenameFolder(project.id, oldFolderPath, newFolderPath)
                  : undefined
              }
              onDeleteFolder={
                onDeleteFolder
                  ? (folderPath) => void onDeleteFolder(project.id, folderPath, true)
                  : undefined
              }
              onRenameFile={(oldPath, newPath) => onRenameFile(project.id, oldPath, newPath)}
              onDeleteFile={(path) => onDeleteFile(project.id, path)}
            />
          </div>
          {terminalOpen && (
            <>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize terminal panel"
                onPointerDown={() => setActiveResizer('terminal')}
                className="h-1.5 cursor-row-resize flex items-center justify-center bg-[#060B1F] border-t border-[#6EA8FF]/18 hover:bg-[#42B9FF]/40 transition-colors shrink-0 group"
              >
                <div className="h-0.5 w-12 rounded-full bg-[#6EA8FF]/28 group-hover:bg-[#7DD3FC]" />
              </div>
              <TerminalPanel
                logs={terminalLogs}
                workspaceStatus={cloudStatus}
                isExecuting={isExecutingCmd}
                heightPx={terminalHeightPx}
                onRunCommand={handleRunTerminalCommand}
                onClearLogs={() => setTerminalLogs([])}
                onRestartWorkspace={handleRestartCloudWorkspace}
                onClose={() => setTerminalOpen(false)}
              />
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col relative">
          {activeResizer && <div className="fixed inset-0 z-50 cursor-col-resize" />}

          <div
            ref={splitContainerRef}
            className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
          >
            {/* Left AI Panel */}
            <div
              style={{ '--ai-w': `${aiWidthPct}%` } as React.CSSProperties}
              className={`${
                mobileTab === 'ai' ? 'flex flex-1' : 'hidden'
              } lg:flex lg:flex-none lg:w-[var(--ai-w)] flex-col min-h-0 min-w-0`}
            >
              <LeftAIPanel
                projectName={project.name}
                messages={project.messages}
                models={models}
                selectedModel={selectedModel}
                aiMode={aiMode}
                activeFilePath={resolvedFilePath || null}
                isStreaming={isStreaming}
                isClearingHistory={isClearingHistory}
                chatError={chatError}
                onDismissChatError={() => setChatError(null)}
                onSelectModel={onSelectModel}
                onChangeAiMode={setAiMode}
                onSendPrompt={(prompt, atts) => void runPromptStream(prompt, atts)}
                onStopGeneration={() => {
                  abortReasonRef.current = 'user';
                  abortControllerRef.current?.abort();
                }}
                onRegenerateMessage={(msgId) => void handleRegenerateMessage(msgId)}
                onRetryMessage={(msgId) => void handleRegenerateMessage(msgId)}
                onClearConversation={handleClearConversation}
                onApplyChanges={(msgId) => void handleApplyChanges(msgId)}
                onRejectChanges={(msgId) => void handleRejectChanges(msgId)}
                linkedRepoLabel={
                  project.githubLink
                    ? `${project.githubLink.fullName} · ${project.githubLink.branch}`
                    : undefined
                }
                onPushAppliedChanges={handleAiCommitAndPush}
                onOpenPricing={() => onNavigate({ name: 'pricing' })}
              />
            </div>

            {/* Drag Handle: AI <-> Code */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize AI panel"
              onPointerDown={() => setActiveResizer('ai')}
              className="hidden lg:flex w-1.5 cursor-col-resize items-center justify-center pf-cockpit-divider hover:bg-[#42B9FF]/45 transition-colors shrink-0 group"
            >
              <div className="w-0.5 h-10 rounded-full bg-[#6EA8FF]/28 group-hover:bg-[#7DD3FC]" />
            </div>

            {/* Center Code Editor Panel (Explorer Left + Monaco Center) */}
            <div
              className={`${
                mobileTab === 'code' ? 'flex flex-1' : 'hidden'
              } lg:flex lg:flex-1 flex-col min-h-0 min-w-0`}
            >
              <RightCodePanel
                files={project.files}
                folders={project.folders}
                selectedFilePath={resolvedFilePath}
                editorPreferences={project.settings?.editorPreferences}
                onSelectFile={setSelectedFilePath}
                onChangeFileContent={(path, content) => onUpdateFile(project.id, path, content)}
                onSaveFile={(path) => {
                  onSaveFile(project.id, path);
                  setPreviewRevision((r) => r + 1);
                  syncIfCloudRunning();
                }}
                onCreateFile={(path) => onCreateFile(project.id, path)}
                onCreateFolder={(folderPath) => onCreateFolder(project.id, folderPath)}
                onRenameFolder={
                  onRenameFolder
                    ? (oldFolderPath, newFolderPath) =>
                        void onRenameFolder(project.id, oldFolderPath, newFolderPath)
                    : undefined
                }
                onDeleteFolder={
                  onDeleteFolder
                    ? (folderPath) => void onDeleteFolder(project.id, folderPath, true)
                    : undefined
                }
                onRenameFile={(oldPath, newPath) => onRenameFile(project.id, oldPath, newPath)}
                onDeleteFile={(path) => onDeleteFile(project.id, path)}
              />
            </div>

            {/* Drag Handle: Code <-> Preview */}
            {showPreview && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Preview panel"
                onPointerDown={() => setActiveResizer('preview')}
                className="hidden lg:flex w-1.5 cursor-col-resize items-center justify-center pf-cockpit-divider hover:bg-[#42B9FF]/45 transition-colors shrink-0 group"
              >
                <div className="w-0.5 h-10 rounded-full bg-[#6EA8FF]/28 group-hover:bg-[#7DD3FC]" />
              </div>
            )}

            {/* Right Live Preview Panel */}
            {showPreview && (
              <div
                style={{ '--preview-w': `${previewWidthPct}%` } as React.CSSProperties}
                className={`${
                  mobileTab === 'preview' ? 'flex flex-1' : 'hidden'
                } lg:flex lg:flex-none lg:w-[var(--preview-w)] flex-col min-h-0 min-w-0`}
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
          </div>

          {terminalOpen && (
            <>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize terminal panel"
                onPointerDown={() => setActiveResizer('terminal')}
                className="h-1.5 cursor-row-resize flex items-center justify-center bg-[#060B1F] border-t border-[#6EA8FF]/18 hover:bg-[#42B9FF]/40 transition-colors shrink-0 group"
              >
                <div className="h-0.5 w-12 rounded-full bg-[#6EA8FF]/28 group-hover:bg-[#7DD3FC]" />
              </div>
              <TerminalPanel
                logs={terminalLogs}
                workspaceStatus={cloudStatus}
                isExecuting={isExecutingCmd}
                heightPx={terminalHeightPx}
                onRunCommand={handleRunTerminalCommand}
                onClearLogs={() => setTerminalLogs([])}
                onRestartWorkspace={handleRestartCloudWorkspace}
                onClose={() => setTerminalOpen(false)}
              />
            </>
          )}
        </div>
      )}

      {/* New App Prompt Studio Modal (AI Builder mode) */}
      {onCreateWithPrompt && (
        <Modal
          open={newPromptModalOpen}
          onClose={() => setNewPromptModalOpen(false)}
          title="Generate New Project"
          subtitle="Describe an application and ProjectForge will scaffold a new cloud workspace."
          maxWidthClass="max-w-3xl"
        >
          <AiPromptStudio
            models={models}
            selectedModel={selectedModel}
            onSelectModel={onSelectModel}
            compact
            onCreateProject={() => {
              setNewPromptModalOpen(false);
              onCreateProject?.();
            }}
            onCreateWithPrompt={async (promptText, framework) => {
              setNewPromptModalOpen(false);
              await onCreateWithPrompt(promptText, framework);
            }}
          />
        </Modal>
      )}

      {/* Version History Modal */}
      <VersionHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        versions={project.versions}
        onSaveSnapshot={(label) => onSaveSnapshot(project.id, label)}
        onRestoreVersion={async (verId) => {
          const res = await onRestoreVersion(project.id, verId);
          setPreviewRevision((r) => r + 1);
          syncIfCloudRunning();
          return res;
        }}
      />

      {/* Project Settings & Details Modal */}
      <Modal
        open={projectSettingsOpen}
        onClose={() => setProjectSettingsOpen(false)}
        title={`Project Settings · ${project.name}`}
        subtitle="Configure project identity, AI reasoning rules, build commands, and editor preferences."
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!settingsName.trim()) {
              setProjectSettingsError('Project name cannot be empty.');
              return;
            }
            setSavingProjectSettings(true);
            setProjectSettingsError(null);
            try {
              if (onUpdateProject) {
                const projRes = await onUpdateProject(project.id, {
                  name: settingsName.trim(),
                  description: settingsDesc.trim(),
                  framework: settingsFramework,
                });
                if (!projRes.ok) {
                  setProjectSettingsError(projRes.error || 'Failed to update project details.');
                  return;
                }
              }
              if (onSaveProjectSettings) {
                const setRes = await onSaveProjectSettings(project.id, {
                  defaultModelId: settingsModel,
                  aiTemperature: settingsTemp,
                  customSystemPrompt: settingsSystemPrompt,
                  buildCommand: settingsBuildCmd.trim() || 'npm run build',
                  outputDirectory: settingsOutputDir.trim() || 'dist',
                  editorPreferences: {
                    editorFont: settingsEditorFont,
                    tabSize: settingsTabSize,
                    wordWrap: true,
                  },
                });
                if (!setRes.ok) {
                  setProjectSettingsError(setRes.error || 'Failed to save project settings.');
                  return;
                }
              }
              setProjectSettingsOpen(false);
            } finally {
              setSavingProjectSettings(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ps-name" className="block text-xs font-medium text-[#DDD6FE] mb-1">
                Project Name
              </label>
              <input
                id="ps-name"
                type="text"
                value={settingsName}
                onChange={(e) => setSettingsName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>

            <div>
              <label htmlFor="ps-framework" className="block text-xs font-medium text-[#DDD6FE] mb-1">
                Framework Preset
              </label>
              <select
                id="ps-framework"
                value={settingsFramework}
                onChange={(e) => setSettingsFramework(e.target.value as ProjectFramework)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              >
                {(['React + Vite', 'Vite', 'Next.js App', 'Node.js', 'Full-Stack API', 'Analytics UI'] as ProjectFramework[]).map((fw) => (
                  <option key={fw} value={fw}>
                    {fw}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ps-desc" className="block text-xs font-medium text-[#DDD6FE] mb-1">
              Description
            </label>
            <textarea
              id="ps-desc"
              rows={2}
              value={settingsDesc}
              onChange={(e) => setSettingsDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ps-model" className="block text-xs font-medium text-[#DDD6FE] mb-1">
                Default AI Model
              </label>
              <select
                id="ps-model"
                value={settingsModel}
                onChange={(e) => setSettingsModel(e.target.value as AIModelId)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.providerLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="ps-temp" className="font-medium text-[#DDD6FE]">
                  AI Temperature
                </label>
                <span className="font-mono text-[#42B9FF]">{settingsTemp.toFixed(2)}</span>
              </div>
              <input
                id="ps-temp"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settingsTemp}
                onChange={(e) => setSettingsTemp(parseFloat(e.target.value))}
                className="w-full accent-[#8257FF] mt-1.5"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ps-prompt" className="block text-xs font-medium text-[#DDD6FE] mb-1">
              Project System Prompt
            </label>
            <textarea
              id="ps-prompt"
              rows={2}
              value={settingsSystemPrompt}
              onChange={(e) => setSettingsSystemPrompt(e.target.value)}
              placeholder="Optional coding conventions or architecture constraints for this project..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="ps-build" className="block text-xs font-medium text-[#DDD6FE] mb-1">
                Build Command
              </label>
              <input
                id="ps-build"
                type="text"
                value={settingsBuildCmd}
                onChange={(e) => setSettingsBuildCmd(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>
            <div>
              <label htmlFor="ps-out" className="block text-xs font-medium text-[#DDD6FE] mb-1">
                Output Dir
              </label>
              <input
                id="ps-out"
                type="text"
                value={settingsOutputDir}
                onChange={(e) => setSettingsOutputDir(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              />
            </div>
            <div>
              <label htmlFor="ps-tab" className="block text-xs font-medium text-[#DDD6FE] mb-1">
                Tab Size
              </label>
              <select
                id="ps-tab"
                value={settingsTabSize}
                onChange={(e) => setSettingsTabSize(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
              >
                <option value={2}>2 spaces</option>
                <option value={4}>4 spaces</option>
              </select>
            </div>
          </div>

          {projectSettingsError && (
            <div className="p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#EDE9FE]">
              {projectSettingsError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/[0.08]">
            {onDeleteProject ? (
              <button
                type="button"
                onClick={() => {
                  setProjectSettingsOpen(false);
                  setDeleteProjectOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#FCA5A5] rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete Project</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setProjectSettingsOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/[0.08] hover:bg-white/[0.05]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProjectSettings}
                className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-50"
              >
                {savingProjectSettings ? 'Saving Settings...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {onDeleteProject && (
        <DeleteProjectModal
          project={deleteProjectOpen ? project : null}
          onClose={() => setDeleteProjectOpen(false)}
          onConfirmDelete={onDeleteProject}
        />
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
            <label className="block text-xs font-medium text-[#DDD6FE] mb-2">
              Target Environment
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['Preview', 'Production'] as const).map((env) => (
                <button
                  key={env}
                  type="button"
                  onClick={() => setDeployEnv(env)}
                  className={`py-2.5 px-3 text-xs font-medium rounded-xl border transition-colors ${
                    deployEnv === env
                      ? 'bg-[#8257FF]/20 border-[#8257FF]/60 text-white'
                      : 'bg-[#080817] border-white/[0.08] text-[#B6A8D9] hover:text-white'
                  }`}
                >
                  {env}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#080817] border border-white/[0.08] text-xs text-[#B6A8D9] space-y-1">
            <div className="flex justify-between">
              <span>Branch</span>
              <span className="font-mono text-white">{project.branch}</span>
            </div>
            <div className="flex justify-between">
              <span>Tracked Files</span>
              <span className="font-mono text-white tabular-nums">{project.files.length}</span>
            </div>
          </div>

          {deployError && (
            <div className="p-3 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] flex items-center justify-between gap-2">
              <span>{deployError}</span>
              <button
                type="button"
                onClick={() => {
                  setDeployModalOpen(false);
                  onNavigate({ name: 'pricing' });
                }}
                className="px-2 py-1 rounded-lg bg-[#080817] border border-[#C4B5FD]/40 text-[#DDD6FE] shrink-0"
              >
                Upgrade
              </button>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDeployModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/[0.08] hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeploying}
              onClick={handleTriggerDeploy}
              className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-50"
            >
              {isDeploying ? 'Staging Manifest...' : 'Create Deployment Manifest'}
            </button>
          </div>
        </div>
      </Modal>

      {/* GitHub OAuth Connect Modal */}
      <GitHubConnectModal
        open={githubConnectOpen}
        onClose={() => setGithubConnectOpen(false)}
        authStatus={githubAuth}
        onAuthChanged={(next) => {
          setGithubAuth(next);
          if (next.connected && !project.githubLink && pendingCommitSummary) {
            void openQuickRepoLinker(pendingCommitSummary);
          } else if (next.connected && project.githubLink && pendingCommitSummary) {
            void preparePushDiffForLink(project.githubLink, pendingCommitSummary);
          }
        }}
      />

      {/* Quick Link Repo Modal inside Builder */}
      <Modal
        open={quickLinkOpen}
        onClose={() => setQuickLinkOpen(false)}
        title="Link GitHub Repository"
        subtitle={`Choose a repository and branch to link with "${project.name}" before pushing AI changes.`}
      >
        <div className="space-y-4">
          {loadingRepos ? (
            <div className="py-6 text-center text-xs text-[#B6A8D9]">
              Loading your GitHub repositories...
            </div>
          ) : availableRepos.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#080817] border border-white/[0.08] text-xs text-[#B6A8D9] space-y-2">
              <p>No repositories loaded yet. Create or import a repository in the GitHub view.</p>
              <button
                type="button"
                onClick={() => {
                  setQuickLinkOpen(false);
                  onNavigate({ name: 'github' });
                }}
                className="btn-purple-gradient px-3 py-1.5 text-xs font-medium text-white rounded-lg"
              >
                Open GitHub Dashboard
              </button>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="builder-repo-select" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
                  Repository
                </label>
                <select
                  id="builder-repo-select"
                  value={selectedRepoFullName}
                  onChange={(e) => {
                    const nextFull = e.target.value;
                    setSelectedRepoFullName(nextFull);
                    const found = availableRepos.find((r) => r.fullName === nextFull);
                    if (found) setSelectedLinkBranch(found.defaultBranch || 'main');
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
                >
                  {availableRepos.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {r.fullName} ({r.visibility})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="builder-branch-input" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
                  Target Branch
                </label>
                <input
                  id="builder-branch-input"
                  type="text"
                  value={selectedLinkBranch}
                  onChange={(e) => setSelectedLinkBranch(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
                />
              </div>
            </>
          )}

          {syncError && (
            <div className="p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE]">
              {syncError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setQuickLinkOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/[0.08] hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedRepoFullName || loadingRepos}
              onClick={handleConfirmQuickLink}
              className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-40"
            >
              Link &amp; Review Diff
            </button>
          </div>
        </div>
      </Modal>

      {/* AI + GitHub Diff Review & Push Modal */}
      {project.githubLink && (
        <GitSyncReviewModal
          open={syncReviewOpen}
          mode="push"
          repoFullName={project.githubLink.fullName}
          branch={project.githubLink.branch}
          diffs={syncDiffs}
          defaultCommitMessage={pendingCommitSummary}
          isSubmitting={syncSubmitting}
          error={syncError}
          onClose={() => setSyncReviewOpen(false)}
          onConfirmPush={handleConfirmBuilderPush}
        />
      )}

      {gitNotice && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#211638] border border-[#42B9FF]/40 text-xs text-[#42B9FF] shadow-xl"
        >
          {gitNotice}
        </div>
      )}
    </div>
  );
}
