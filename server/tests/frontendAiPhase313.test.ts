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
  ATTACHMENT_LIMITS,
  extractStreamingPreviewText,
  isServerUuid,
  parseChangeSetFromResponse,
  prepareAttachmentsForComposer,
  reconcileAiTurnMessages,
  resolveWorkspaceModel,
  streamWorkspacePrompt,
  stripAttachmentContent,
} from '../../src/services/aiService.ts';
import {
  applyFileOperations,
  isSafeWorkspaceFilePath,
  validateFileOperations,
} from '../../src/services/fileService.ts';
import {
  deleteAiHistoryApi,
  PlatformApiError,
} from '../../src/services/platformApiService.ts';
import type {
  AIModelOption,
  ChatMessage,
  ComposerAttachment,
  Project,
} from '../../src/types/index.ts';

const TEST_USER = {
  userId: '33333333-3333-4333-8333-333333333333',
  email: 'phase313-frontend@projectforge.dev',
};
const TEST_PROJECT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TEST_TOKEN = 'pf-test-token-phase313';

function makeSampleProject(): Project {
  return {
    id: TEST_PROJECT_ID,
    name: 'Phase 3.1.3 Frontend Test App',
    slug: 'phase-313-frontend-test-app',
    description: 'Test project for Phase 3.1.3 frontend integration',
    framework: 'React + Vite',
    status: 'Ready',
    updatedAt: 'Just now',
    previewUrl: '',
    branch: 'main',
    repoName: '',
    previewVariant: 'custom',
    folders: ['src', 'src/components'],
    files: [
      {
        id: 'file_1',
        name: 'App.tsx',
        path: 'src/App.tsx',
        folder: 'src',
        language: 'tsx',
        content: 'export default function App() { return <h1>Hello</h1>; }\n',
        savedContent: 'export default function App() { return <h1>Hello</h1>; }\n',
        updatedAt: 'Just now',
        modified: false,
      },
      {
        id: 'file_2',
        name: 'Header.tsx',
        path: 'src/components/Header.tsx',
        folder: 'src/components',
        language: 'tsx',
        content: 'export function Header() { return <header>Nav</header>; }\n',
        savedContent: 'export function Header() { return <header>Nav</header>; }\n',
        updatedAt: 'Just now',
        modified: false,
      },
    ],
    versions: [],
    messages: [],
    settings: {
      projectId: TEST_PROJECT_ID,
      defaultModelId: 'gemini-3-pro',
      aiTemperature: 0.3,
      customSystemPrompt: 'Prefer concise TypeScript.',
      buildCommand: 'npm run build',
      outputDirectory: 'dist',
      editorPreferences: {
        editorFont: 'JetBrains Mono',
        tabSize: 2,
        wordWrap: true,
      },
    },
  };
}

function makeSseResponse(events: Array<{ event: string; data: unknown }>): Response {
  const payload = events
    .map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`)
    .join('');
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function makeFakeFile(name: string, content: string, type = 'text/plain', sizeOverride?: number) {
  return {
    name,
    size: sizeOverride ?? new TextEncoder().encode(content).byteLength,
    type,
    async text() {
      return content;
    },
  };
}

// ============================================================================
// 1. Message ID Reconciliation
// ============================================================================

test('reconcileAiTurnMessages replaces temporary IDs with server UUIDs on success and error, strips attachment content, and prevents duplicates', () => {
  const serverUserId = '11111111-1111-4111-8111-111111111111';
  const serverAssistantId = '22222222-2222-4222-8222-222222222222';
  const rawAttachment = {
    id: 'att_1',
    name: 'schema.sql',
    sizeLabel: '1 KB',
    kind: 'schema' as const,
    content: 'CREATE TABLE secrets_not_stored_in_chat (id int);',
  };

  const initialMessages: ChatMessage[] = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      role: 'user',
      content: 'Earlier question',
      timestamp: '10:00',
    },
    {
      id: 'msg_u_temp_1',
      role: 'user',
      content: 'Update Header.tsx',
      timestamp: '10:01',
      attachments: [rawAttachment as unknown as ChatMessage['attachments'] extends Array<infer T> ? T : never],
    },
    {
      id: 'msg_a_temp_1',
      role: 'assistant',
      modelId: 'gemini-4-hydrogen',
      content: '',
      timestamp: '10:01',
      isStreaming: true,
    },
  ];

  // Success reconciliation preserving pendingChanges
  const pendingChanges = {
    mode: 'edit' as const,
    summary: 'Updated Header component',
    status: 'pending' as const,
    operations: [
      {
        action: 'upsert' as const,
        path: 'src/components/Header.tsx',
        language: 'tsx' as const,
        content: 'export function Header() { return <header>Updated</header>; }',
      },
    ],
  };

  const reconciled = reconcileAiTurnMessages(initialMessages, {
    tempUserId: 'msg_u_temp_1',
    tempAssistantId: 'msg_a_temp_1',
    serverUserId,
    serverAssistantId,
    assistantPatch: {
      isStreaming: false,
      content: 'Header updated.',
      pendingChanges,
    },
  });

  assert.equal(reconciled.length, 3);
  assert.equal(reconciled[1].id, serverUserId);
  assert.equal(isServerUuid(reconciled[1].id), true);
  assert.equal('content' in (reconciled[1].attachments?.[0] ?? {}), false);
  assert.equal(reconciled[2].id, serverAssistantId);
  assert.equal(reconciled[2].pendingChanges?.summary, 'Updated Header component');
  assert.equal(reconciled[2].isStreaming, false);

  // Error reconciliation (failed SSE event that still returned persisted UUIDs)
  const failedUserId = '33333333-3333-4333-8333-333333333331';
  const failedAssistantId = '33333333-3333-4333-8333-333333333332';
  const withFailedTurn: ChatMessage[] = [
    ...reconciled,
    { id: 'msg_u_temp_2', role: 'user', content: 'Broken turn', timestamp: '10:02' },
    { id: 'msg_a_temp_2', role: 'assistant', content: '', timestamp: '10:02', isStreaming: true },
  ];

  const reconciledError = reconcileAiTurnMessages(withFailedTurn, {
    tempUserId: 'msg_u_temp_2',
    tempAssistantId: 'msg_a_temp_2',
    serverUserId: failedUserId,
    serverAssistantId: failedAssistantId,
    assistantPatch: {
      isStreaming: false,
      error: 'Upstream provider timeout',
      errorCode: 'PROVIDER_TIMEOUT',
      retryable: true,
    },
  });

  assert.equal(reconciledError.length, 5);
  assert.equal(reconciledError[3].id, failedUserId);
  assert.equal(reconciledError[4].id, failedAssistantId);
  assert.equal(reconciledError[4].retryable, true);

  // Deduplication guarantee if reconciled ID already exists
  const withDuplicate = reconcileAiTurnMessages(
    [
      ...reconciledError,
      { id: 'msg_a_dup', role: 'assistant', content: 'Fresh', timestamp: '10:03', isStreaming: true },
    ],
    {
      tempAssistantId: 'msg_a_dup',
      serverAssistantId: failedAssistantId,
      assistantPatch: { isStreaming: false, content: 'Deduplicated' },
    }
  );
  assert.equal(withDuplicate.filter((m) => m.id === failedAssistantId).length, 1);
  assert.equal(withDuplicate.find((m) => m.id === failedAssistantId)?.content, 'Deduplicated');
});

// ============================================================================
// 2. Mode Selection & Ask Read-Only Enforcement
// ============================================================================

test('Ask mode never parses or signals file changes while Edit and Scaffold parse validated operations', () => {
  const responseWithBlock = [
    'Here is an explanation of the architecture.',
    '```projectforge-changes',
    JSON.stringify({
      mode: 'edit',
      summary: 'Should be ignored in ask mode',
      operations: [
        {
          action: 'upsert',
          path: 'src/App.tsx',
          content: 'export default function App() { return <div>Changed</div>; }',
        },
      ],
    }),
    '```',
  ].join('\n');

  const askParsed = parseChangeSetFromResponse(responseWithBlock, 'ask');
  assert.equal(askParsed.pendingChanges, undefined);
  assert.ok(askParsed.displayContent.includes('Here is an explanation'));

  const askPreview = extractStreamingPreviewText(
    'Thinking...\n```projectforge-changes\n{"operations":[]}',
    'ask'
  );
  assert.equal(askPreview.isWritingFiles, false);

  const editPreview = extractStreamingPreviewText(
    'Updating file...\n```projectforge-changes\n{"operations":[]}',
    'edit'
  );
  assert.equal(editPreview.isWritingFiles, true);
  assert.equal(editPreview.visibleText, 'Updating file...');

  const editParsed = parseChangeSetFromResponse(responseWithBlock, 'edit');
  assert.ok(editParsed.pendingChanges);
  assert.equal(editParsed.pendingChanges.operations.length, 1);
  assert.equal(editParsed.pendingChanges.operations[0].path, 'src/App.tsx');

  const scaffoldParsed = parseChangeSetFromResponse(responseWithBlock, 'scaffold');
  assert.ok(scaffoldParsed.pendingChanges);
  assert.equal(scaffoldParsed.pendingChanges.operations.length, 1);
});

// ============================================================================
// 3. Scaffold Auto-Apply Path Validation & Deterministic File Application
// ============================================================================

test('validateFileOperations and applyFileOperations block unsafe paths and apply valid operations cleanly', () => {
  assert.equal(isSafeWorkspaceFilePath('src/components/Card.tsx'), true);
  assert.equal(isSafeWorkspaceFilePath('../etc/passwd'), false);
  assert.equal(isSafeWorkspaceFilePath('/etc/shadow'), false);
  assert.equal(isSafeWorkspaceFilePath('C:\\Windows\\System32\\evil.ts'), false);
  assert.equal(isSafeWorkspaceFilePath('src/bad\0file.ts'), false);
  assert.equal(isSafeWorkspaceFilePath('src/./nested/../escape.ts'), false);

  const rawText = [
    'Scaffolding new card component.',
    '```projectforge-changes',
    JSON.stringify({
      mode: 'create',
      summary: 'Add Card component',
      operations: [
        { action: 'upsert', path: '../escape.ts', content: 'bad' },
        { action: 'upsert', path: '/etc/passwd', content: 'bad' },
        {
          action: 'upsert',
          path: 'src/components/Card.tsx',
          content: 'export const Card = () => <div>Card</div>;',
        },
        { action: 'delete', path: 'src/components/Header.tsx' },
      ],
    }),
    '```',
  ].join('\n');

  const parsed = parseChangeSetFromResponse(rawText, 'scaffold');
  assert.deepEqual(parsed.rejectedOperationPaths, ['../escape.ts', '/etc/passwd']);
  assert.ok(parsed.pendingChanges);
  assert.equal(parsed.pendingChanges.operations.length, 2);

  const project = makeSampleProject();
  const { validOperations } = validateFileOperations(parsed.pendingChanges.operations);
  const applied = applyFileOperations(project.files, project.folders, validOperations);

  assert.equal(applied.files.some((f) => f.path === 'src/components/Card.tsx'), true);
  assert.equal(applied.files.some((f) => f.path === 'src/components/Header.tsx'), false);
  assert.equal(applied.files.some((f) => f.path.includes('escape')), false);
  assert.deepEqual(applied.changedPaths, [
    'src/components/Card.tsx',
    'src/components/Header.tsx',
  ]);
});

// ============================================================================
// 4. Attachments Validation, Content Forwarding & Metadata Sanitization
// ============================================================================

test('prepareAttachmentsForComposer enforces limits, blocks secrets/binaries, reads text contents, and stripAttachmentContent removes raw content', async () => {
  const secretEnv = makeFakeFile('.env', 'SECRET_KEY=123');
  const secretLocal = makeFakeFile('.env.local', 'API_KEY=456');
  const secretPem = makeFakeFile('private.pem', '-----BEGIN PRIVATE KEY-----');
  const secretJson = makeFakeFile('secrets.json', '{"token":"abc"}');
  const binaryPng = makeFakeFile('logo.png', 'PNGDATA', 'image/png');
  const nullByteFile = makeFakeFile('weird.txt', 'hello\0world', 'text/plain');
  const oversizedFile = makeFakeFile('huge.ts', 'x', 'text/plain', ATTACHMENT_LIMITS.maxBytesPerFile + 10);
  const validTs = makeFakeFile('types.ts', 'export interface User { id: string; }\n', 'text/typescript');
  const validSql = makeFakeFile('schema.sql', 'CREATE TABLE items (id uuid primary key);\n', 'application/sql');

  const result = await prepareAttachmentsForComposer(
    [
      secretEnv,
      secretLocal,
      secretPem,
      secretJson,
      binaryPng,
      nullByteFile,
      oversizedFile,
      validTs,
      validSql,
    ],
    []
  );

  assert.equal(result.accepted.length, 2);
  assert.equal(result.accepted[0].name, 'types.ts');
  assert.equal(result.accepted[0].kind, 'code');
  assert.ok(result.accepted[0].content.includes('interface User'));
  assert.equal(result.accepted[1].name, 'schema.sql');
  assert.equal(result.accepted[1].kind, 'schema');
  assert.equal(result.rejectedReasons.length, 7);

  // Enforce max 5 count limit across existing + new files
  const existingFive: ComposerAttachment[] = Array.from({ length: 5 }, (_, i) => ({
    id: `att_${i}`,
    name: `file${i}.ts`,
    sizeLabel: '1 KB',
    kind: 'code',
    content: 'export const x = 1;',
  }));
  const overflow = await prepareAttachmentsForComposer(
    [makeFakeFile('extra.ts', 'export const y = 2;')],
    existingFive
  );
  assert.equal(overflow.accepted.length, 0);
  assert.equal(overflow.rejectedReasons.length, 1);

  // Ensure stripAttachmentContent removes raw file content before persistence
  const stripped = stripAttachmentContent(result.accepted);
  assert.equal(stripped.length, 2);
  assert.equal('content' in stripped[0], false);
  assert.equal(stripped[0].name, 'types.ts');
  assert.equal(stripped[1].kind, 'schema');
});

// ============================================================================
// 5. Active File Context & Attachments Payload Forwarding
// ============================================================================

test('streamWorkspacePrompt forwards mode, activeFilePath, and attachment contents to POST /api/ai/chat', async () => {
  let capturedUrl = '';
  let capturedBody: Record<string, unknown> | null = null;
  const project = makeSampleProject();
  const attachments: ComposerAttachment[] = [
    {
      id: 'att_spec_1',
      name: 'spec.md',
      sizeLabel: '1 KB',
      kind: 'text',
      mimeType: 'text/markdown',
      content: '# Feature Spec\nAdd dark header.',
    },
  ];

  const userUuid = '44444444-4444-4444-8444-444444444441';
  const asstUuid = '44444444-4444-4444-8444-444444444442';

  const result = await streamWorkspacePrompt({
    project,
    prompt: 'Explain the active header component using the spec.',
    modelId: 'gemini-4-hydrogen',
    mode: 'ask',
    activeFilePath: 'src/components/Header.tsx',
    attachments,
    history: [],
    signal: new AbortController().signal,
    onChunk: () => {},
    fetcher: async (input, init) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return makeSseResponse([
        { event: 'chunk', data: { delta: 'Header renders a semantic nav element.' } },
        {
          event: 'done',
          data: {
            ok: true,
            mode: 'ask',
            userMessageId: userUuid,
            assistantMessageId: asstUuid,
            usage: {
              inputTokens: 120,
              outputTokens: 30,
              totalTokens: 150,
              source: 'provider',
              creditsUsed: 1,
            },
          },
        },
      ]);
    },
  });

  assert.equal(capturedUrl, '/api/ai/chat');
  assert.ok(capturedBody);
  const bodyObj = capturedBody as Record<string, unknown>;
  assert.equal(bodyObj.mode, 'ask');
  assert.equal(bodyObj.activeFilePath, 'src/components/Header.tsx');
  assert.ok(Array.isArray(bodyObj.attachments));
  const sentAttachments = bodyObj.attachments as Array<{ name: string; content: string }>;
  assert.equal(sentAttachments[0].name, 'spec.md');
  assert.equal(sentAttachments[0].content, '# Feature Spec\nAdd dark header.');

  assert.equal(result.userMessageId, userUuid);
  assert.equal(result.assistantMessageId, asstUuid);
  assert.equal(result.mode, 'ask');
  assert.equal(result.pendingChanges, undefined);
  assert.equal(result.usage?.totalTokens, 150);
  assert.equal(result.usage?.creditsUsed, 1);
});

// ============================================================================
// 6. Project Default Model Resolution & Error Handling (HTTP + SSE + Aborted)
// ============================================================================

test('resolveWorkspaceModel initializes project default, preserves explicit selection, and falls back for unconfigured optional providers', () => {
  const models: AIModelOption[] = [
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen',
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      envVarName: 'GEMINI_API_KEY',
      configured: true,
      optional: false,
      isDefault: true,
      contextWindow: '2M',
      description: 'Default Gemini model',
    },
    {
      id: 'gemini-3-pro',
      name: 'Gemini 3 Pro',
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      envVarName: 'GEMINI_API_KEY',
      configured: true,
      optional: false,
      isDefault: false,
      contextWindow: '2M',
      description: 'Gemini Pro',
    },
    {
      id: 'gpt-4o',
      name: 'GPT-4o',
      provider: 'openai',
      providerLabel: 'OpenAI',
      envVarName: 'OPENAI_API_KEY',
      configured: false,
      optional: true,
      isDefault: false,
      contextWindow: '128K',
      description: 'OpenAI optional model',
    },
  ];

  // Uses configured project default
  assert.equal(resolveWorkspaceModel('gemini-3-pro', models).modelId, 'gemini-3-pro');

  // Falls back gracefully when project default points to unconfigured optional provider
  const fallbackRes = resolveWorkspaceModel('gpt-4o', models, {
    preserveExplicitUnconfigured: false,
  });
  assert.equal(fallbackRes.modelId, 'gemini-4-hydrogen');
  assert.equal(fallbackRes.fellBackFrom, 'gpt-4o');

  // Preserves explicit user model selection even if unconfigured (shows clear banner instead of hijacking dropdown)
  const explicitRes = resolveWorkspaceModel('gpt-4o', models, {
    preserveExplicitUnconfigured: true,
  });
  assert.equal(explicitRes.modelId, 'gpt-4o');
});

test('streamWorkspacePrompt handles 429 rate limits, 503 missing keys, SSE error reconciliation, and aborted streams cleanly', async () => {
  const project = makeSampleProject();

  // 429 with Retry-After header -> retryable: true
  const rateLimitRes = await streamWorkspacePrompt({
    project,
    prompt: 'Hello',
    modelId: 'gemini-4-hydrogen',
    mode: 'ask',
    history: [],
    signal: new AbortController().signal,
    onChunk: () => {},
    fetcher: async () =>
      new Response(
        JSON.stringify({
          error: 'Too many AI requests.',
          code: 'AI_RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: 18,
        }),
        { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '18' } }
      ),
  });
  assert.equal(rateLimitRes.error?.code, 'AI_RATE_LIMIT_EXCEEDED');
  assert.equal(rateLimitRes.error?.retryable, true);
  assert.equal(rateLimitRes.error?.retryAfterSeconds, 18);

  // 503 MISSING_API_KEY -> retryable: false
  const missingKeyRes = await streamWorkspacePrompt({
    project,
    prompt: 'Hello',
    modelId: 'gpt-4o',
    mode: 'ask',
    history: [],
    signal: new AbortController().signal,
    onChunk: () => {},
    fetcher: async () =>
      new Response(
        JSON.stringify({
          error: 'OPENAI_API_KEY is missing.',
          code: 'MISSING_API_KEY',
          envVar: 'OPENAI_API_KEY',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      ),
  });
  assert.equal(missingKeyRes.error?.code, 'MISSING_API_KEY');
  assert.equal(missingKeyRes.error?.retryable, false);
  assert.equal(missingKeyRes.error?.envVar, 'OPENAI_API_KEY');

  // SSE mid-stream error with persisted UUIDs
  const errUserUuid = '55555555-5555-4555-8555-555555555551';
  const errAsstUuid = '55555555-5555-4555-8555-555555555552';
  const sseErrorRes = await streamWorkspacePrompt({
    project,
    prompt: 'Stream failure',
    modelId: 'gemini-4-hydrogen',
    mode: 'edit',
    history: [],
    signal: new AbortController().signal,
    onChunk: () => {},
    fetcher: async () =>
      makeSseResponse([
        { event: 'chunk', data: { delta: 'Partial text ' } },
        {
          event: 'error',
          data: {
            message: 'Provider stream dropped.',
            code: 'PROVIDER_STREAM_ERROR',
            retryable: true,
            userMessageId: errUserUuid,
            assistantMessageId: errAsstUuid,
          },
        },
      ]),
  });
  assert.equal(sseErrorRes.userMessageId, errUserUuid);
  assert.equal(sseErrorRes.assistantMessageId, errAsstUuid);
  assert.equal(sseErrorRes.error?.retryable, true);
  assert.equal(sseErrorRes.displayContent, 'Partial text');

  // Server-reported aborted stream -> aborted: true, no pendingChanges parsed
  const abortedRes = await streamWorkspacePrompt({
    project,
    prompt: 'Stop early',
    modelId: 'gemini-4-hydrogen',
    mode: 'scaffold',
    history: [],
    signal: new AbortController().signal,
    onChunk: () => {},
    fetcher: async () =>
      makeSseResponse([
        { event: 'chunk', data: { delta: 'Partial output before cancel' } },
        {
          event: 'done',
          data: {
            ok: true,
            aborted: true,
            userMessageId: errUserUuid,
            assistantMessageId: errAsstUuid,
          },
        },
      ]),
  });
  assert.equal(abortedRes.aborted, true);
  assert.equal(abortedRes.pendingChanges, undefined);
  assert.equal(abortedRes.displayContent, 'Partial output before cancel');
});

// ============================================================================
// 7. End-to-End Integration: Clear History, Regenerate Without Duplicates,
//    and Zero Redundant PUT /api/projects/:projectId/messages Calls
// ============================================================================

test('End-to-end: streamWorkspacePrompt + deleteAiHistoryApi reconcile UUIDs, regenerate without duplicates, clear history cleanly, and preserve state on failure', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-gemini-key-phase313';

  const now = new Date().toISOString();
  const projects: DbProjectRow[] = [
    {
      id: TEST_PROJECT_ID,
      user_id: TEST_USER.userId,
      name: 'Phase 3.1.3 E2E Project',
      slug: 'phase-313-e2e-project',
      description: 'End to end test',
      framework: 'React + Vite',
      status: 'Ready',
      preview_variant: 'custom',
      preview_url: '',
      branch: 'main',
      repo_name: null,
      folders: ['src'],
      created_at: now,
      updated_at: now,
    },
  ];
  const aiHistory: DbAiHistoryRow[] = [];
  const activityLogs: DbActivityLogRow[] = [];
  let tick = 0;
  const nextIso = () => new Date(Date.now() + ++tick * 25).toISOString();

  const adapter: PlatformOpsDbAdapter = {
    async getProjectById(projectId) {
      return projects.find((p) => p.id === projectId) ?? null;
    },
    async listProjectsByUser(userId) {
      return projects.filter((p) => p.user_id === userId);
    },
    async updateProjectStatus(projectId, userId, status) {
      const p = projects.find((item) => item.id === projectId && item.user_id === userId);
      if (p) p.status = status;
    },
    async listFilesByProject() {
      return [];
    },
    async listAiHistoryByProject(projectId, userId) {
      return aiHistory
        .filter((h) => h.project_id === projectId && h.user_id === userId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async getAiHistoryById(messageId) {
      return aiHistory.find((h) => h.id === messageId) ?? null;
    },
    async insertAiHistory(input) {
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
        created_at: nextIso(),
      };
      aiHistory.push(row);
      return row;
    },
    async updateAiHistory(messageId, userId, patch) {
      const row = aiHistory.find((r) => r.id === messageId && r.user_id === userId);
      if (!row) throw new Error('Row not found');
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.pending_changes !== undefined) row.pending_changes = patch.pending_changes;
      if (patch.changed_files !== undefined) row.changed_files = patch.changed_files;
      return row;
    },
    async deleteAiHistoryRows(projectId, userId, messageIds) {
      let deleted = 0;
      for (let i = aiHistory.length - 1; i >= 0; i--) {
        const row = aiHistory[i]!;
        if (row.project_id !== projectId || row.user_id !== userId) continue;
        if (messageIds && !messageIds.includes(row.id)) continue;
        aiHistory.splice(i, 1);
        deleted++;
      }
      return deleted;
    },
    async getProjectSettingsForAi() {
      return {
        default_model_id: 'gemini-4-hydrogen',
        custom_system_prompt: 'Follow strict TypeScript rules.',
      };
    },
    async listDeploymentsByUser() {
      return [];
    },
    async getDeploymentById() {
      return null;
    },
    async insertDeployment() {
      throw new Error('Not needed');
    },
    async updateDeployment() {
      throw new Error('Not needed');
    },
    async listEnvVarsByUser() {
      return [];
    },
    async getEnvVarById() {
      return null;
    },
    async upsertEnvVar() {
      throw new Error('Not needed');
    },
    async updateEnvVar() {
      throw new Error('Not needed');
    },
    async deleteEnvVar() {
      return false;
    },
    async listDomainsByUser() {
      return [];
    },
    async getDomainById() {
      return null;
    },
    async getDomainByName() {
      return null;
    },
    async insertDomain() {
      throw new Error('Not needed');
    },
    async updateDomain() {
      throw new Error('Not needed');
    },
    async deleteDomain() {
      return false;
    },
    async listApiConfigurationsByUser() {
      return [];
    },
    async getApiConfigurationById() {
      return null;
    },
    async findApiConfigurationByKey() {
      return null;
    },
    async insertApiConfiguration() {
      throw new Error('Not needed');
    },
    async updateApiConfiguration() {
      throw new Error('Not needed');
    },
    async deleteApiConfiguration() {
      return false;
    },
    async listActivityLogsByUser(userId) {
      return activityLogs.filter((l) => l.user_id === userId);
    },
    async insertActivityLog(input) {
      const created: DbActivityLogRow = {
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
        created_at: nextIso(),
      };
      activityLogs.push(created);
      return created;
    },
  };

  let callCount = 0;
  const mockGeminiClient = {
    interactions: {
      async create() {
        callCount += 1;
        const replyText =
          callCount === 1
            ? 'First response describing Header.tsx.'
            : 'Regenerated response with improved explanation.';
        async function* stream() {
          yield { event_type: 'interaction.created', interaction: { id: `inter_${callCount}` } };
          yield {
            event_type: 'step.delta',
            delta: { type: 'text', text: replyText },
          };
          yield {
            event_type: 'interaction.completed',
            interaction: {
              id: `inter_${callCount}`,
              usage: {
                total_input_tokens: 90,
                total_output_tokens: 20,
                total_tokens: 110,
              },
            },
          };
        }
        return stream();
      },
    },
  } as unknown as GeminiInteractionsClient;

  const platformOps = createPlatformOpsService(adapter);
  const app = createApp({
    platformOps,
    geminiClientOverride: mockGeminiClient,
    aiRateLimit: { windowMs: 60_000, maxRequests: 50 },
    verifyToken: async (token) => {
      if (token === TEST_TOKEN) {
        return {
          userId: TEST_USER.userId,
          email: TEST_USER.email,
          role: 'user',
          emailConfirmed: true,
        };
      }
      return null;
    },
    resolveUserRole: async () => 'user',
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const requestedRoutes: string[] = [];

  const apiFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(input);
    requestedRoutes.push(`${init?.method ?? 'GET'} ${path}`);
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${TEST_TOKEN}`);
    return fetch(`${baseUrl}${path}`, { ...init, headers });
  };

  try {
    const project = makeSampleProject();
    let localMessages: ChatMessage[] = [];

    // Turn 1: send prompt and reconcile IDs
    const tempUser1 = 'msg_u_turn1';
    const tempAsst1 = 'msg_a_turn1';
    localMessages.push(
      { id: tempUser1, role: 'user', content: 'Explain Header.tsx', timestamp: 'Just now' },
      { id: tempAsst1, role: 'assistant', content: '', timestamp: 'Just now', isStreaming: true }
    );

    const turn1 = await streamWorkspacePrompt({
      project,
      prompt: 'Explain Header.tsx',
      modelId: 'gemini-4-hydrogen',
      mode: 'ask',
      activeFilePath: 'src/components/Header.tsx',
      history: [],
      signal: new AbortController().signal,
      onChunk: () => {},
      fetcher: apiFetch,
    });

    assert.equal(turn1.error, undefined);
    assert.ok(isServerUuid(turn1.userMessageId));
    assert.ok(isServerUuid(turn1.assistantMessageId));

    localMessages = reconcileAiTurnMessages(localMessages, {
      tempUserId: tempUser1,
      tempAssistantId: tempAsst1,
      serverUserId: turn1.userMessageId,
      serverAssistantId: turn1.assistantMessageId,
      assistantPatch: {
        isStreaming: false,
        content: turn1.displayContent,
      },
    });
    assert.equal(aiHistory.length, 2);
    assert.equal(localMessages.length, 2);
    assert.equal(localMessages[0].id, turn1.userMessageId);
    assert.equal(localMessages[1].id, turn1.assistantMessageId);

    // Regenerate Turn 1: truncate from userMsg.id on server, then re-stream
    const delRes = await deleteAiHistoryApi(TEST_PROJECT_ID, {
      fromMessageId: localMessages[0].id,
      fetcher: apiFetch,
    });
    assert.equal(delRes.ok, true);
    assert.equal(delRes.deletedCount, 2);
    assert.equal(aiHistory.length, 0);

    localMessages = [];
    const tempUser2 = 'msg_u_turn2';
    const tempAsst2 = 'msg_a_turn2';
    localMessages.push(
      { id: tempUser2, role: 'user', content: 'Explain Header.tsx', timestamp: 'Just now' },
      { id: tempAsst2, role: 'assistant', content: '', timestamp: 'Just now', isStreaming: true }
    );

    const turn2 = await streamWorkspacePrompt({
      project,
      prompt: 'Explain Header.tsx',
      modelId: 'gemini-4-hydrogen',
      mode: 'ask',
      activeFilePath: 'src/components/Header.tsx',
      history: [],
      signal: new AbortController().signal,
      onChunk: () => {},
      fetcher: apiFetch,
    });

    localMessages = reconcileAiTurnMessages(localMessages, {
      tempUserId: tempUser2,
      tempAssistantId: tempAsst2,
      serverUserId: turn2.userMessageId,
      serverAssistantId: turn2.assistantMessageId,
      assistantPatch: {
        isStreaming: false,
        content: turn2.displayContent,
      },
    });

    // Exactly 1 user + 1 assistant row persisted (no duplicates!)
    assert.equal(aiHistory.length, 2);
    assert.equal(localMessages.length, 2);
    assert.equal(localMessages[1].content, 'Regenerated response with improved explanation.');
    assert.notEqual(localMessages[1].id, turn1.assistantMessageId);

    // Verify failure on bad fromMessageId throws PlatformApiError (caller preserves state)
    await assert.rejects(
      () =>
        deleteAiHistoryApi(TEST_PROJECT_ID, {
          fromMessageId: '99999999-9999-4999-8999-999999999999',
          fetcher: apiFetch,
        }),
      (err: unknown) => err instanceof PlatformApiError && err.status === 404
    );
    // History untouched after failed truncation
    assert.equal(aiHistory.length, 2);

    // Clear full conversation history
    const clearRes = await deleteAiHistoryApi(TEST_PROJECT_ID, { fetcher: apiFetch });
    assert.equal(clearRes.ok, true);
    assert.equal(clearRes.deletedCount, 2);
    assert.equal(aiHistory.length, 0);

    // Verify ZERO redundant PUT /api/projects/:projectId/messages calls were made
    assert.equal(
      requestedRoutes.some((r) => r.startsWith('PUT ') && r.includes('/messages')),
      false
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevGeminiKey;
    }
  }
});
