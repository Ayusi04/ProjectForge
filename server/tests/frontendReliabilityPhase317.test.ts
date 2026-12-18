import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../../server.ts';
import type { GeminiInteractionsClient } from '../aiProviders.ts';
import {
  createPlatformOpsService,
  type DbActivityLogRow,
  type PlatformOpsDbAdapter,
} from '../services/platformOpsService.ts';
import type { DbAiHistoryRow, DbProjectRow } from '../services/workspaceService.ts';
import {
  executeAbortedTurnReconciliation,
  isServerUuid,
  reconcileAbortedTurnWithServerHistory,
  streamWorkspacePrompt,
} from '../../src/services/aiService.ts';
import {
  deleteAiHistoryApi,
  fetchAiHistoryApi,
} from '../../src/services/platformApiService.ts';
import {
  capturePendingApplyRollbackSnapshot,
  executeApplyPendingChangesFlow,
  rollbackOptimisticPendingApply,
} from '../../src/hooks/useProjectStore.ts';
import type {
  AiHistoryEntryDto,
  ChatMessage,
  PendingChangeSet,
  Project,
} from '../../src/types/index.ts';

const USER_ID = '77777777-7777-4777-8777-777777777777';
const USER_EMAIL = 'phase317@projectforge.dev';
const PROJECT_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa317';
const PROJECT_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb317';
const TOKEN = 'pf-test-token-phase317';

function makeProject(projectId = PROJECT_A_ID): Project {
  return {
    id: projectId,
    name: 'Phase 3.1.7 Reliability App',
    slug: 'phase-317-reliability-app',
    description: 'Regression test project for Phase 3.1.7',
    framework: 'React + Vite',
    status: 'Draft',
    updatedAt: '5m ago',
    previewUrl: '',
    branch: 'main',
    repoName: '',
    previewVariant: 'custom',
    folders: ['src', 'src/components'],
    files: [
      {
        id: 'file_app',
        name: 'App.tsx',
        path: 'src/App.tsx',
        folder: 'src',
        language: 'tsx',
        content: 'export default function App() { return <h1>Original</h1>; }\n',
        savedContent: 'export default function App() { return <h1>Original</h1>; }\n',
        modified: false,
        updatedAt: '5m ago',
      },
      {
        id: 'file_legacy',
        name: 'Legacy.tsx',
        path: 'src/components/Legacy.tsx',
        folder: 'src/components',
        language: 'tsx',
        content: 'export function Legacy() { return <p>Keep me</p>; }\n',
        savedContent: 'export function Legacy() { return <p>Keep me</p>; }\n',
        modified: false,
        updatedAt: '5m ago',
      },
    ],
    fileCount: 2,
    versions: [
      {
        id: 'ver_baseline',
        label: 'v1.0 Baseline',
        summary: 'Initial baseline snapshot',
        createdAt: '10m ago',
        modifiedFiles: ['src/App.tsx'],
        filesSnapshot: [
          {
            id: 'file_app',
            name: 'App.tsx',
            path: 'src/App.tsx',
            folder: 'src',
            language: 'tsx',
            content: 'export default function App() { return <h1>Original</h1>; }\n',
            savedContent: 'export default function App() { return <h1>Original</h1>; }\n',
            modified: false,
            updatedAt: '10m ago',
          },
        ],
      },
    ],
    versionCount: 1,
    messages: [],
    hydrated: true,
  };
}

function createInMemoryPlatformEnv() {
  const nowIso = new Date().toISOString();
  const projectRow: DbProjectRow = {
    id: PROJECT_A_ID,
    user_id: USER_ID,
    name: 'Phase 3.1.7 Reliability App',
    slug: 'phase-317-reliability-app',
    description: 'Test project',
    framework: 'React + Vite',
    status: 'Ready',
    preview_url: '',
    branch: 'main',
    repo_name: '',
    folders: ['src', 'src/components'],
    preview_variant: 'custom',
    created_at: nowIso,
    updated_at: nowIso,
  };

  const historyRows: DbAiHistoryRow[] = [];
  const activityLogs: DbActivityLogRow[] = [];
  let rowSeq = 0;

  const db: PlatformOpsDbAdapter = {
    async getProjectById(projectId) {
      return projectId === PROJECT_A_ID ? projectRow : null;
    },
    async listProjectsByUser(userId) {
      return userId === USER_ID ? [projectRow] : [];
    },
    async updateProjectStatus() {},
    async listFilesByProject() {
      return [];
    },
    async listAiHistoryByProject(projectId, userId) {
      return historyRows
        .filter((r) => r.project_id === projectId && r.user_id === userId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async getAiHistoryById(messageId) {
      return historyRows.find((r) => r.id === messageId) ?? null;
    },
    async insertAiHistory(input) {
      rowSeq += 1;
      const row: DbAiHistoryRow = {
        id: crypto.randomUUID(),
        project_id: input.project_id,
        user_id: input.user_id,
        role: input.role,
        content: input.content,
        provider_id: input.provider_id,
        model_id: input.model_id,
        changed_files: input.changed_files,
        pending_changes: input.pending_changes,
        attachments: input.attachments,
        tokens_input: input.tokens_input,
        tokens_output: input.tokens_output,
        credits_used: input.credits_used,
        status: input.status,
        error_message: input.error_message,
        error_code: input.error_code,
        created_at: new Date(Date.now() + rowSeq * 10).toISOString(),
      };
      historyRows.push(row);
      return row;
    },
    async updateAiHistory(messageId, userId, patch) {
      const idx = historyRows.findIndex((r) => r.id === messageId && r.user_id === userId);
      if (idx === -1) throw new Error('History row not found');
      historyRows[idx] = { ...historyRows[idx]!, ...patch };
      return historyRows[idx]!;
    },
    async deleteAiHistoryRows(projectId, userId, messageIds) {
      let deleted = 0;
      for (let i = historyRows.length - 1; i >= 0; i--) {
        const r = historyRows[i]!;
        if (r.project_id !== projectId || r.user_id !== userId) continue;
        if (messageIds && !messageIds.includes(r.id)) continue;
        historyRows.splice(i, 1);
        deleted += 1;
      }
      return deleted;
    },
    async getProjectSettingsForAi() {
      return {
        default_model_id: 'gemini-3-pro',
        custom_system_prompt: null,
      };
    },
    async listDeploymentsByUser() { return []; },
    async getDeploymentById() { return null; },
    async insertDeployment() { throw new Error('unused'); },
    async updateDeployment() { throw new Error('unused'); },
    async listEnvVarsByUser() { return []; },
    async getEnvVarById() { return null; },
    async upsertEnvVar() { throw new Error('unused'); },
    async updateEnvVar() { throw new Error('unused'); },
    async deleteEnvVar() { return false; },
    async listDomainsByUser() { return []; },
    async getDomainById() { return null; },
    async getDomainByName() { return null; },
    async insertDomain() { throw new Error('unused'); },
    async updateDomain() { throw new Error('unused'); },
    async deleteDomain() { return false; },
    async listApiConfigurationsByUser() { return []; },
    async getApiConfigurationById() { return null; },
    async findApiConfigurationByKey() { return null; },
    async insertApiConfiguration() { throw new Error('unused'); },
    async updateApiConfiguration() { throw new Error('unused'); },
    async deleteApiConfiguration() { return false; },
    async listActivityLogsByUser() { return activityLogs; },
    async insertActivityLog(input) {
      const row: DbActivityLogRow = {
        id: crypto.randomUUID(),
        user_id: input.user_id,
        project_id: input.project_id ?? null,
        action: input.action,
        resource_type: input.resource_type,
        resource_id: input.resource_id ?? null,
        severity: input.severity ?? 'info',
        ip_address: input.ip_address ?? null,
        user_agent: input.user_agent ?? null,
        metadata: input.metadata ?? {},
        created_at: new Date().toISOString(),
      };
      activityLogs.push(row);
      return row;
    },
  };

  return {
    historyRows,
    platformOps: createPlatformOpsService(db),
  };
}

// ============================================================================
// FIX 1 TESTS — Aborted-Turn Reconciliation & Regeneration After Stop
// ============================================================================

test('FIX 1 End-to-End: Stopping an active AI generation reconciles temp IDs to server UUIDs without duplicates and allows Regenerate to truncate server history', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-gemini-phase317-key';

  const { historyRows, platformOps } = createInMemoryPlatformEnv();

  // Seed one earlier completed turn in the DB that must remain untouched when regenerating the stopped turn
  const earlierTurn = await platformOps.recordAiChatTurn({
    projectId: PROJECT_A_ID,
    userId: USER_ID,
    prompt: 'First completed prompt',
    providerId: 'gemini',
    modelId: 'gemini-3-pro',
    responseContent: 'First completed response.',
    tokensInput: 10,
    tokensOutput: 12,
    creditsUsed: 1,
  });

  // Mock Gemini client that streams a first chunk, then pauses until aborted so we can trigger real Stop mid-stream
  const geminiClientOverride: GeminiInteractionsClient = {
    interactions: {
      create: (async (_params: unknown, opts?: { signal?: AbortSignal }) => {
        async function* slowStream() {
          yield {
            event_type: 'step.delta',
            delta: { type: 'text', text: 'Partial draft of the refactored header' },
          };
          await new Promise<void>((resolve) => {
            if (opts?.signal?.aborted) {
              resolve();
              return;
            }
            const timer = setTimeout(resolve, 3_000);
            opts?.signal?.addEventListener(
              'abort',
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          });
        }
        return slowStream();
      }) as unknown as GeminiInteractionsClient['interactions']['create'],
    } as unknown as GeminiInteractionsClient['interactions'],
  };

  const app = createApp({
    platformOps,
    geminiClientOverride,
    aiRateLimit: { maxRequests: 25, windowMs: 60_000 },
    verifyToken: async (token) =>
      token === TOKEN
        ? { userId: USER_ID, email: USER_EMAIL, role: 'user', emailConfirmed: true }
        : null,
    resolveUserRole: async () => 'user',
  });

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const authedFetcher = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' && input.startsWith('/') ? `${baseUrl}${input}` : input;
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${TOKEN}`);
    return fetch(url, {
      ...init,
      headers,
    });
  };

  try {
    const project = makeProject(PROJECT_A_ID);
    const localMessages: ChatMessage[] = [
      {
        id: earlierTurn.userMessage.id,
        role: 'user',
        content: earlierTurn.userMessage.content,
        timestamp: '10:00',
      },
      {
        id: earlierTurn.assistantMessage.id,
        role: 'assistant',
        content: earlierTurn.assistantMessage.content,
        timestamp: '10:00',
      },
    ];
    const knownServerIds = localMessages.map((m) => m.id);

    const tempUserId = 'msg_u_temp_stop_1';
    const tempAssistantId = 'msg_a_temp_stop_1';
    const promptText = 'Refactor the header component';
    localMessages.push(
      { id: tempUserId, role: 'user', content: promptText, timestamp: '10:01' },
      { id: tempAssistantId, role: 'assistant', content: '', timestamp: '10:01', isStreaming: true }
    );

    const streamController = new AbortController();
    let streamedPartial = '';
    let abortedByClient = false;

    try {
      await streamWorkspacePrompt({
        project,
        prompt: promptText,
        modelId: 'gemini-4-hydrogen',
        mode: 'ask',
        history: localMessages.slice(0, 2),
        signal: streamController.signal,
        fetcher: authedFetcher,
        onChunk: (visibleText) => {
          streamedPartial = visibleText;
          const idx = localMessages.findIndex((m) => m.id === tempAssistantId);
          if (idx !== -1) {
            localMessages[idx] = { ...localMessages[idx]!, content: visibleText };
          }
          // User clicks Stop immediately after receiving the first partial chunk
          if (visibleText.includes('Partial draft')) {
            streamController.abort();
          }
        },
      });
    } catch (err) {
      abortedByClient =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError') ||
        streamController.signal.aborted;
    }

    assert.equal(abortedByClient, true, 'Client fetch must abort immediately on Stop');
    assert.ok(streamedPartial.includes('Partial draft'));

    // Mirror BuilderWorkspacePage catch block marking local assistant stopped immediately
    const asstIdx = localMessages.findIndex((m) => m.id === tempAssistantId);
    localMessages[asstIdx] = {
      ...localMessages[asstIdx]!,
      isStreaming: false,
      aborted: true,
      errorCode: 'STREAM_ABORTED',
      error: undefined,
    };

    // Wait briefly for server's async disconnect persistence or let bounded retry catch it
    let currentMessages = [...localMessages];
    const reconcileController = new AbortController();
    const reconcileResult = await executeAbortedTurnReconciliation({
      projectId: PROJECT_A_ID,
      tempUserId,
      tempAssistantId,
      promptContent: promptText,
      hadPartialOutput: true,
      knownServerIds,
      signal: reconcileController.signal,
      isStillValid: () => true,
      getCurrentMessages: () => currentMessages,
      applyMessages: (next) => {
        currentMessages = next;
      },
      fetchHistory: (pid, opts) => fetchAiHistoryApi(pid, { ...opts, fetcher: authedFetcher }),
      retryDelayMs: 120,
      maxAttempts: 2,
    });

    assert.equal(reconcileResult.reconciled, true, 'Aborted turn must reconcile against server history');
    assert.equal(isServerUuid(reconcileResult.serverUserId), true);
    assert.equal(isServerUuid(reconcileResult.serverAssistantId), true);

    // No duplicate messages; exact count is 4 (earlier 2 + aborted 2)
    assert.equal(currentMessages.length, 4);
    assert.equal(
      currentMessages.some((m) => m.id === tempUserId || m.id === tempAssistantId),
      false,
      'Temporary client IDs must be replaced with server UUIDs'
    );

    const reconciledUser = currentMessages[2]!;
    const reconciledAssistant = currentMessages[3]!;
    assert.equal(reconciledUser.id, reconcileResult.serverUserId);
    assert.equal(reconciledAssistant.id, reconcileResult.serverAssistantId);
    assert.equal(reconciledAssistant.aborted, true, 'Stopped indicator must be preserved');
    assert.equal(reconciledAssistant.errorCode, 'STREAM_ABORTED');
    assert.equal(reconciledAssistant.error, undefined);
    assert.ok(
      reconciledAssistant.content.includes('Partial draft'),
      'Partial assistant output must be preserved'
    );

    // Verify Regeneration after Stop truncates the exact intended server-side history
    assert.equal(historyRows.length, 4);
    const deleteRes = await deleteAiHistoryApi(PROJECT_A_ID, {
      fromMessageId: reconciledUser.id,
      fetcher: authedFetcher,
    });
    assert.equal(deleteRes.ok, true);
    assert.equal(deleteRes.deletedCount, 2, 'Only the aborted turn (user + assistant) must be truncated');
    assert.equal(historyRows.length, 2, 'Earlier completed turn must remain persisted on the server');
    assert.equal(historyRows[0]!.id, earlierTurn.userMessage.id);
    assert.equal(historyRows[1]!.id, earlierTurn.assistantMessage.id);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

test('FIX 1 Resilience & Isolation: Reconciliation failure preserves local messages, switching projects cancels reconciliation, and foreign-project entries are rejected', async () => {
  const earlierId = '11111111-1111-4111-8111-111111111111';
  const tempUserId = 'msg_u_temp_resilience';
  const tempAssistantId = 'msg_a_temp_resilience';

  const initialMessages: ChatMessage[] = [
    { id: earlierId, role: 'user', content: 'Earlier message', timestamp: '10:00' },
    { id: tempUserId, role: 'user', content: 'Build dashboard', timestamp: '10:01' },
    {
      id: tempAssistantId,
      role: 'assistant',
      content: 'Partial dashboard layout...',
      timestamp: '10:01',
      isStreaming: false,
      aborted: true,
      errorCode: 'STREAM_ABORTED',
    },
  ];

  // 1. Network / 500 failure must gracefully preserve all local messages untouched
  let messagesAfterError = [...initialMessages];
  let applyCalledOnError = false;
  const failResult = await executeAbortedTurnReconciliation({
    projectId: PROJECT_A_ID,
    tempUserId,
    tempAssistantId,
    promptContent: 'Build dashboard',
    hadPartialOutput: true,
    knownServerIds: [earlierId],
    signal: new AbortController().signal,
    isStillValid: () => true,
    getCurrentMessages: () => messagesAfterError,
    applyMessages: (next) => {
      applyCalledOnError = true;
      messagesAfterError = next;
    },
    fetchHistory: async () => {
      throw new Error('503 Service Unavailable');
    },
    retryDelayMs: 0,
  });

  assert.equal(failResult.reconciled, false);
  assert.equal(applyCalledOnError, false);
  assert.deepEqual(messagesAfterError, initialMessages);

  // 2. Switching projects while reconciliation is in flight must NOT apply updates to Project A or Project B
  let activeProjectId = PROJECT_A_ID;
  const projectAMessages = [...initialMessages];
  const projectBMessages: ChatMessage[] = [
    { id: '99999999-9999-4999-8999-999999999999', role: 'user', content: 'Project B chat', timestamp: '10:00' },
  ];
  let mutatedOnSwitch = false;
  const switchController = new AbortController();

  const switchResult = await executeAbortedTurnReconciliation({
    projectId: PROJECT_A_ID,
    tempUserId,
    tempAssistantId,
    promptContent: 'Build dashboard',
    hadPartialOutput: true,
    knownServerIds: [earlierId],
    signal: switchController.signal,
    isStillValid: () => activeProjectId === PROJECT_A_ID,
    getCurrentMessages: () => projectAMessages,
    applyMessages: () => {
      mutatedOnSwitch = true;
    },
    fetchHistory: async () => {
      // Simulate user switching to Project B while history request is in flight
      activeProjectId = PROJECT_B_ID;
      switchController.abort();
      return [
        {
          id: '22222222-2222-4222-8222-222222222222',
          projectId: PROJECT_A_ID,
          role: 'user',
          content: 'Build dashboard',
          timestamp: '10:01',
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          projectId: PROJECT_A_ID,
          role: 'assistant',
          content: 'Partial dashboard layout...',
          aborted: true,
          errorCode: 'STREAM_ABORTED',
          status: 'completed',
          timestamp: '10:01',
        },
      ];
    },
    retryDelayMs: 0,
  });

  assert.equal(switchResult.reconciled, false);
  assert.equal(mutatedOnSwitch, false);
  assert.equal(projectBMessages.length, 1);

  // 3. Foreign-project history payload must be rejected fail-closed
  const foreignEntries: AiHistoryEntryDto[] = [
    {
      id: '44444444-4444-4444-8444-444444444444',
      projectId: PROJECT_B_ID,
      role: 'user',
      content: 'Build dashboard',
      timestamp: '10:01',
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      projectId: PROJECT_B_ID,
      role: 'assistant',
      content: 'Wrong project content',
      aborted: true,
      errorCode: 'STREAM_ABORTED',
      timestamp: '10:01',
    },
  ];
  const foreignCheck = reconcileAbortedTurnWithServerHistory(initialMessages, foreignEntries, {
    projectId: PROJECT_A_ID,
    tempUserId,
    tempAssistantId,
    promptContent: 'Build dashboard',
    knownServerIds: [earlierId],
  });
  assert.equal(foreignCheck.matched, false);
  assert.deepEqual(foreignCheck.messages, initialMessages);

  // 4. Bounded retry: if attempt 1 has not yet persisted the aborted row, attempt 2 succeeds without extra calls
  let fetchCalls = 0;
  let retriedMessages = [...initialMessages];
  const retryRes = await executeAbortedTurnReconciliation({
    projectId: PROJECT_A_ID,
    tempUserId,
    tempAssistantId,
    promptContent: 'Build dashboard',
    hadPartialOutput: true,
    knownServerIds: [earlierId],
    signal: new AbortController().signal,
    isStillValid: () => true,
    getCurrentMessages: () => retriedMessages,
    applyMessages: (next) => {
      retriedMessages = next;
    },
    fetchHistory: async () => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return [{ id: earlierId, projectId: PROJECT_A_ID, role: 'user', content: 'Earlier message', timestamp: '10:00' }];
      }
      return [
        { id: earlierId, projectId: PROJECT_A_ID, role: 'user', content: 'Earlier message', timestamp: '10:00' },
        {
          id: '66666666-6666-4666-8666-666666666666',
          projectId: PROJECT_A_ID,
          role: 'user',
          content: 'Build dashboard',
          timestamp: '10:01',
        },
        {
          id: '77777777-7777-4777-8777-777777777777',
          projectId: PROJECT_A_ID,
          role: 'assistant',
          content: 'Partial dashboard layout...',
          aborted: true,
          errorCode: 'STREAM_ABORTED',
          status: 'completed',
          timestamp: '10:01',
        },
      ];
    },
    retryDelayMs: 5,
    maxAttempts: 2,
  });

  assert.equal(fetchCalls, 2);
  assert.equal(retryRes.reconciled, true);
  assert.equal(retriedMessages.length, 3);
  assert.equal(retriedMessages[1]!.id, '66666666-6666-4666-8666-666666666666');
  assert.equal(retriedMessages[2]!.id, '77777777-7777-4777-8777-777777777777');
  assert.equal(retriedMessages[2]!.aborted, true);
});

// ============================================================================
// FIX 2 TESTS — Optimistic Rollback in applyPendingChanges
// ============================================================================

function makeProjectWithPendingChanges(): {
  project: Project;
  messageId: string;
  pendingChanges: PendingChangeSet;
} {
  const project = makeProject(PROJECT_A_ID);
  const messageId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const pendingChanges: PendingChangeSet = {
    mode: 'edit',
    summary: 'Update App, add Hero in new folder, and delete Legacy',
    status: 'pending',
    operations: [
      {
        action: 'upsert',
        path: 'src/App.tsx',
        language: 'tsx',
        content: 'export default function App() { return <h1>Updated</h1>; }\n',
      },
      {
        action: 'upsert',
        path: 'src/features/Hero.tsx',
        language: 'tsx',
        content: 'export function Hero() { return <section>Hero</section>; }\n',
      },
      {
        action: 'delete',
        path: 'src/components/Legacy.tsx',
      },
    ],
  };

  project.messages = [
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      role: 'user',
      content: 'Apply multi-file update',
      timestamp: '10:00',
    },
    {
      id: messageId,
      role: 'assistant',
      content: 'Ready to apply changes.',
      timestamp: '10:01',
      status: 'completed',
      pendingChanges,
    },
  ];
  return { project, messageId, pendingChanges };
}

test('FIX 2: Successful applyPendingChanges persists batch first, updates AI message status to applied, and updates files/folders/versions', async () => {
  const { project: initialProject, messageId } = makeProjectWithPendingChanges();
  let currentProject = initialProject;
  const callOrder: string[] = [];
  const errors: Array<string | null> = [];
  const savingStates: boolean[] = [];

  const result = await executeApplyPendingChangesFlow({
    projectId: currentProject.id,
    messageId,
    isAuthenticated: true,
    inFlightKeys: new Set<string>(),
    getProject: () => currentProject,
    updateProject: (_pid, updater) => {
      currentProject = updater(currentProject);
    },
    setSaving: (s) => savingStates.push(s),
    setError: (e) => errors.push(e),
    persistBatch: async (_pid, payload) => {
      callOrder.push('persistBatch');
      assert.ok((payload.files ?? []).some((f) => f.path === 'src/features/Hero.tsx'));
      assert.deepEqual(payload.deletedPaths, ['src/components/Legacy.tsx']);
      return { project: { ...currentProject }, version: currentProject.versions[0] ?? null };
    },
    persistMessageStatus: async (_pid, msgId, status, changedFiles) => {
      callOrder.push(`persistMessageStatus:${status}`);
      assert.equal(msgId, messageId);
      assert.equal(status, 'applied');
      assert.equal(changedFiles?.length, 3);
      return {
        id: msgId,
        projectId: currentProject.id,
        role: 'assistant',
        content: 'Ready to apply changes.',
        status: 'applied',
        timestamp: 'Just now',
      };
    },
    persistSyncMessages: async () => {
      throw new Error('Should not call syncProjectMessagesApi for server UUID');
    },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(callOrder, ['persistBatch', 'persistMessageStatus:applied']);
  assert.deepEqual(savingStates, [true, false]);
  assert.equal(errors[errors.length - 1], null);
  assert.equal(currentProject.files.some((f) => f.path === 'src/features/Hero.tsx'), true);
  assert.equal(currentProject.files.some((f) => f.path === 'src/components/Legacy.tsx'), false);
  assert.equal(currentProject.folders.includes('src/features'), true);
  assert.equal(currentProject.versions.length, 2);
  const appliedMsg = currentProject.messages.find((m) => m.id === messageId)!;
  assert.equal(appliedMsg.pendingChanges?.status, 'applied');
  assert.equal(appliedMsg.changedFiles?.length, 3);
});

test('FIX 2: Failed batch save rolls back files, folders, versions, status, and AI message status without leaving a false Applied status', async () => {
  const { project: initialProject, messageId } = makeProjectWithPendingChanges();
  const originalSnapshot = structuredClone(initialProject);
  let currentProject = initialProject;
  let statusApiCalled = false;
  let lastError: string | null = null;
  let observedOptimisticApplyDuringSave = false;
  const inFlightKeys = new Set<string>();

  const result = await executeApplyPendingChangesFlow({
    projectId: currentProject.id,
    messageId,
    isAuthenticated: true,
    inFlightKeys,
    getProject: () => currentProject,
    updateProject: (_pid, updater) => {
      currentProject = updater(currentProject);
    },
    setSaving: () => {},
    setError: (err) => {
      lastError = err;
    },
    persistBatch: async () => {
      // Confirm optimistic update was active during the request and concurrent apply is blocked
      observedOptimisticApplyDuringSave =
        currentProject.messages.find((m) => m.id === messageId)?.pendingChanges?.status === 'applied' &&
        currentProject.versions.length === 2;

      const concurrentRes = await executeApplyPendingChangesFlow({
        projectId: currentProject.id,
        messageId,
        isAuthenticated: true,
        inFlightKeys,
        getProject: () => currentProject,
        updateProject: () => {
          throw new Error('Concurrent apply must not mutate state');
        },
        setSaving: () => {},
        setError: () => {},
      });
      assert.equal(concurrentRes.ok, false);

      throw new Error('Supabase batch file write failed (500)');
    },
    persistMessageStatus: async () => {
      statusApiCalled = true;
      throw new Error('Should not be called when batch save fails');
    },
    persistSyncMessages: async () => {
      throw new Error('Should not be called');
    },
  });

  assert.equal(observedOptimisticApplyDuringSave, true);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Supabase batch file write failed (500)');
  assert.equal(lastError, 'Supabase batch file write failed (500)');
  assert.equal(statusApiCalled, false, 'Server message status must not be marked applied when batch save fails');
  assert.equal(inFlightKeys.size, 0, 'In-flight guard must be released after failure');

  // Exact restoration of files, folders, versions, counts, status, and AI message status
  assert.deepEqual(currentProject.files, originalSnapshot.files);
  assert.deepEqual(currentProject.folders, originalSnapshot.folders);
  assert.deepEqual(currentProject.versions, originalSnapshot.versions);
  assert.equal(currentProject.versionCount, originalSnapshot.versionCount);
  assert.equal(currentProject.fileCount, originalSnapshot.fileCount);
  assert.equal(currentProject.status, originalSnapshot.status);
  assert.equal(currentProject.updatedAt, originalSnapshot.updatedAt);

  const restoredMsg = currentProject.messages.find((m) => m.id === messageId)!;
  assert.equal(restoredMsg.pendingChanges?.status, 'pending', 'Must never leave false Applied status after failure');
  assert.equal(restoredMsg.changedFiles, undefined);
  assert.equal(currentProject.messages.length, 2);
});

test('FIX 2: Failed message status persistence after batch save keeps server files but reverts message status so UI never falsely shows Applied, and rejectPendingChanges remains intact', async () => {
  const { project: initialProject, messageId } = makeProjectWithPendingChanges();
  let currentProject = initialProject;
  let reportedError: string | null = null;

  const result = await executeApplyPendingChangesFlow({
    projectId: currentProject.id,
    messageId,
    isAuthenticated: true,
    inFlightKeys: new Set<string>(),
    getProject: () => currentProject,
    updateProject: (_pid, updater) => {
      currentProject = updater(currentProject);
    },
    setSaving: () => {},
    setError: (err) => {
      reportedError = err;
    },
    persistBatch: async () => ({
      project: structuredClone(currentProject),
      version: currentProject.versions[0] ?? null,
    }),
    persistMessageStatus: async () => {
      throw new Error('Failed to update AI message status (500)');
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.error, 'Failed to update AI message status (500)');
  assert.equal(reportedError, 'Failed to update AI message status (500)');
  // Server-saved files remain in sync while AI message status is NOT falsely 'applied'
  assert.equal(currentProject.files.some((f) => f.path === 'src/features/Hero.tsx'), true);
  assert.equal(
    currentProject.messages.find((m) => m.id === messageId)?.pendingChanges?.status,
    'pending'
  );

  // Pure rollback helper preserves unrelated messages added while apply was in flight
  const snap = capturePendingApplyRollbackSnapshot(initialProject, messageId, 'ver_opt');
  const withExtraMsg: Project = {
    ...currentProject,
    messages: [
      ...currentProject.messages,
      { id: 'msg_unrelated', role: 'user', content: 'Unrelated note', timestamp: '10:02' },
    ],
  };
  const rolledBack = rollbackOptimisticPendingApply(withExtraMsg, snap);
  assert.equal(rolledBack.messages.some((m) => m.id === 'msg_unrelated'), true);
  assert.equal(rolledBack.messages.find((m) => m.id === messageId)?.pendingChanges?.status, 'pending');
  assert.deepEqual(rolledBack.files, initialProject.files);

  // Verify existing rejectPendingChanges server status contract remains intact
  const { platformOps } = createInMemoryPlatformEnv();
  const savedTurn = await platformOps.recordAiChatTurn({
    projectId: PROJECT_A_ID,
    userId: USER_ID,
    prompt: 'Propose edit to reject',
    providerId: 'gemini',
    modelId: 'gemini-3-pro',
    responseContent: 'Here is a proposal',
    pendingChanges: {
      mode: 'edit',
      summary: 'Edit App.tsx',
      status: 'pending',
      operations: [{ action: 'upsert', path: 'src/App.tsx', content: 'export default 1;' }],
    },
  });
  const rejectedDto = await platformOps.updateAiMessageStatus(
    PROJECT_A_ID,
    savedTurn.assistantMessage.id,
    USER_ID,
    { status: 'rejected' }
  );
  assert.equal(rejectedDto.status, 'rejected');
  assert.equal(
    (rejectedDto.pendingChanges as PendingChangeSet | null)?.status,
    'rejected'
  );
});
