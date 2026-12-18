import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createApp } from '../../server.ts';
import {
  buildProjectContextBudget,
  isBlockedSecretFilename,
  sanitizePromptAttachments,
} from '../aiProviders.ts';
import { createPlatformOpsService } from '../services/platformOpsService.ts';
import {
  MAX_SAFE_FILE_PATH_LENGTH,
  assertSafeFilePath,
} from '../services/securityMiddleware.ts';
import { createWorkspaceService } from '../services/workspaceService.ts';
import { LeftAIPanel, type LeftAIPanelProps } from '../../src/components/workspace/LeftAIPanel.tsx';
import { validateAttachmentCandidate } from '../../src/services/aiService.ts';
import { isSafeWorkspaceFilePath } from '../../src/services/fileService.ts';
import { normalizeServerProject } from '../../src/services/workspaceApiService.ts';
import type { AIModelOption, ChatMessage, Project } from '../../src/types/index.ts';

const USER_ID = '77777777-7777-4777-8777-777777777777';
const PROJECT_ID = '66666666-6666-4666-8666-666666666666';

const TEST_MODELS: AIModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    description: 'Default AI provider',
    contextWindow: '1M',
    envVarName: 'GEMINI_API_KEY',
    configured: true,
    isDefault: true,
  },
];

function createTestPanelProps(overrides: Partial<LeftAIPanelProps> = {}): LeftAIPanelProps {
  return {
    projectName: 'Phase 3.1.6 Project',
    messages: [],
    models: TEST_MODELS,
    selectedModel: 'gemini-4-hydrogen',
    aiMode: 'edit',
    activeFilePath: 'src/App.tsx',
    isStreaming: false,
    onSelectModel: () => {},
    onChangeAiMode: () => {},
    onSendPrompt: () => {},
    onStopGeneration: () => {},
    onRegenerateMessage: () => {},
    onRetryMessage: () => {},
    onClearConversation: async () => ({ ok: true }),
    onApplyChanges: () => {},
    onRejectChanges: () => {},
    onOpenPricing: () => {},
    ...overrides,
  };
}

// ============================================================================
// FIX 1 — RESTORE STOPPED BADGE AFTER RELOAD
// ============================================================================

test('FIX 1: Aborted AI turns persist STREAM_ABORTED, hydrate aborted: true via workspace & platformOps DTOs, and render Stopped badge after reload', async () => {
  const historyRows: Array<Record<string, unknown>> = [];
  const nowIso = new Date().toISOString();

  const fakePlatformDb: Record<string, unknown> = {
    async getProjectById(id: string) {
      if (id !== PROJECT_ID) return null;
      return {
        id: PROJECT_ID,
        user_id: USER_ID,
        name: 'Reload Test Project',
        framework: 'React + Vite',
        status: 'Draft',
      };
    },
    async listProjectsByUser() { return []; },
    async updateProjectStatus() {},
    async listFilesByProject() { return []; },
    async listAiHistoryByProject(pid: string, uid: string) {
      return historyRows.filter((r) => r.project_id === pid && r.user_id === uid);
    },
    async getAiHistoryById(id: string) {
      return historyRows.find((r) => r.id === id) ?? null;
    },
    async insertAiHistory(input: Record<string, unknown>) {
      const row = { id: crypto.randomUUID(), created_at: nowIso, ...input };
      historyRows.push(row);
      return row;
    },
    async updateAiHistory() { throw new Error('unused'); },
    async insertActivityLog(input: Record<string, unknown>) {
      return { id: crypto.randomUUID(), created_at: nowIso, ...input };
    },
  };

  const platformOps = createPlatformOpsService(fakePlatformDb as never);
  const saved = await platformOps.recordAiChatTurn({
    projectId: PROJECT_ID,
    userId: USER_ID,
    prompt: 'Generate a full dashboard',
    providerId: 'gemini',
    modelId: 'gemini-4-hydrogen',
    responseContent: 'Partial answer before user stopped generation.',
    tokensInput: 100,
    tokensOutput: 25,
    creditsUsed: 1,
    aborted: true,
  });

  // DB row preserves schema CHECK constraint ('completed') + error_code ('STREAM_ABORTED')
  assert.equal(saved.assistantMessage.status, 'completed');
  assert.equal(saved.assistantMessage.errorCode, 'STREAM_ABORTED');
  assert.equal(saved.assistantMessage.aborted, true);

  // Hydrate the same persisted row via WorkspaceService (simulating GET /api/projects/:id after reload)
  const fakeWorkspaceDb: Record<string, unknown> = {
    async getProjectById(id: string) {
      if (id !== PROJECT_ID) return null;
      return {
        id: PROJECT_ID,
        user_id: USER_ID,
        name: 'Reload Test Project',
        slug: 'reload-test-project',
        description: 'Testing aborted message reload',
        framework: 'React + Vite',
        status: 'Draft',
        preview_url: '',
        branch: 'main',
        repo_name: '',
        folders: ['src'],
        preview_variant: 'custom',
        created_at: nowIso,
        updated_at: nowIso,
      };
    },
    async listFilesByProject() { return []; },
    async listVersionsByProject() { return []; },
    async getSettingsForProject() { return null; },
    async listMessagesByProject() { return historyRows; },
  };

  const workspaceService = createWorkspaceService(fakeWorkspaceDb as never);
  const serverProject = await workspaceService.getProject(PROJECT_ID, USER_ID);
  const serverAssistantMsg = serverProject.messages.find((m) => m.role === 'assistant');
  assert.ok(serverAssistantMsg);
  assert.equal(serverAssistantMsg.status, 'completed');
  assert.equal(serverAssistantMsg.errorCode, 'STREAM_ABORTED');
  assert.equal(serverAssistantMsg.aborted, true);

  // Hydrate via frontend normalizeServerProject (both with aborted: true and with only errorCode: 'STREAM_ABORTED')
  const hydrated = normalizeServerProject(serverProject as unknown as Project);
  const hydratedAssistant = hydrated.messages.find((m) => m.role === 'assistant')!;
  assert.equal(hydratedAssistant.aborted, true);

  const hydratedLegacyDto = normalizeServerProject({
    ...(serverProject as unknown as Project),
    messages: [
      {
        id: serverAssistantMsg.id,
        role: 'assistant',
        content: serverAssistantMsg.content,
        timestamp: serverAssistantMsg.timestamp,
        status: 'completed',
        errorCode: 'STREAM_ABORTED',
      } as ChatMessage,
    ],
  });
  assert.equal(hydratedLegacyDto.messages[0]?.aborted, true);

  // Render LeftAIPanel using a message carrying only status: 'completed' + errorCode: 'STREAM_ABORTED'
  const html = renderToStaticMarkup(
    React.createElement(
      LeftAIPanel,
      createTestPanelProps({
        messages: [
          {
            id: serverAssistantMsg.id,
            role: 'assistant',
            content: 'Partial answer before user stopped generation.',
            timestamp: '10:30 AM',
            status: 'completed',
            errorCode: 'STREAM_ABORTED',
          },
        ],
      })
    )
  );
  assert.ok(html.includes('Stopped'), 'LeftAIPanel must render Stopped badge for persisted STREAM_ABORTED rows');
  assert.ok(!html.includes('role="alert"'), 'Aborted partial response must not render as an error alert card');
});

// ============================================================================
// FIX 2 — STRENGTHEN BACKEND SECRET ATTACHMENT FILTERING
// ============================================================================

test('FIX 2: Backend and frontend secret filters reject .env*, private keys, secrets.*, and credentials.*, while permitting .env.example', () => {
  const blockedNames = [
    '.env',
    '.env.local',
    '.env.production',
    '.env.development',
    '.env.test',
    'config/.env.staging',
    'server.pem',
    'private.key',
    'cert.p12',
    'bundle.pfx',
    'keystore.jks',
    'release.keystore',
    'id_rsa',
    'id_rsa.pub',
    'id_rsa_prod',
    'id_ed25519',
    'id_dsa',
    'id_ecdsa.pem',
    'secrets.json',
    'secret.yaml',
    'secrets.yml',
    'secrets.txt',
    'credentials.json',
    'credential.toml',
    'credentials.csv',
  ];

  for (const name of blockedNames) {
    assert.equal(isBlockedSecretFilename(name), true, `Backend must block secret filename: ${name}`);
    const feResult = validateAttachmentCandidate({
      name,
      size: 128,
      mimeType: 'text/plain',
    });
    assert.equal(feResult.ok, false, `Frontend must block secret filename: ${name}`);
  }

  // Safe example and normal source files must remain allowed
  const safeNames = [
    '.env.example',
    'config/.env.example',
    'src/App.tsx',
    'schema.sql',
    'package.json',
    'README.md',
  ];
  for (const name of safeNames) {
    assert.equal(isBlockedSecretFilename(name), false, `Backend must allow safe filename: ${name}`);
    const feResult = validateAttachmentCandidate({
      name,
      size: 128,
      mimeType: 'text/plain',
    });
    assert.equal(feResult.ok, true, `Frontend must allow safe filename: ${name}`);
  }

  // sanitizePromptAttachments must omit secret content even with allowed MIME types (text/plain, application/json)
  const sanitized = sanitizePromptAttachments([
    { name: '.env.local', mimeType: 'text/plain', content: 'SUPABASE_SERVICE_ROLE_KEY=super-secret' },
    { name: 'credentials.json', mimeType: 'application/json', content: '{"private_key":"secret"}' },
    { name: 'id_rsa', mimeType: 'text/plain', content: '-----BEGIN OPENSSH PRIVATE KEY-----' },
    { name: '.env.example', mimeType: 'text/plain', content: 'SUPABASE_URL=\nGEMINI_API_KEY=\n' },
  ]);

  assert.equal(sanitized.length, 4);
  assert.equal(sanitized[0]?.content, null);
  assert.equal(sanitized[0]?.omittedReason, 'blocked secret or sensitive file');
  assert.equal(sanitized[1]?.content, null);
  assert.equal(sanitized[1]?.omittedReason, 'blocked secret or sensitive file');
  assert.equal(sanitized[2]?.content, null);
  assert.equal(sanitized[2]?.omittedReason, 'blocked secret or sensitive file');
  assert.equal(sanitized[3]?.name, '.env.example');
  assert.ok(sanitized[3]?.content?.includes('SUPABASE_URL='));
});

// ============================================================================
// FIX 3 — STRENGTHEN BACKEND FILE PATH VALIDATION
// ============================================================================

test('FIX 3: assertSafeFilePath and isSafeWorkspaceFilePath enforce consistent strict raw-path validation', () => {
  const unsafePaths = [
    '',
    '   ',
    // Windows drive-letter & UNC paths
    'C:\\Windows\\System32\\config',
    'C:/Windows/System32/drivers/etc/hosts',
    'D:relative.ts',
    '\\\\server\\share\\file.ts',
    '\\etc\\passwd',
    // Absolute POSIX paths
    '/etc/passwd',
    '/src/App.tsx',
    // Protocol-like & double-slash paths
    'file:///etc/passwd',
    'https://evil.example/payload.ts',
    'data:text/plain,evil',
    'javascript:alert(1)',
    '//evil.example/file.ts',
    'src//App.tsx',
    'src/components/',
    // Traversal segments
    '.',
    '..',
    '../etc/passwd',
    './src/App.tsx',
    'src/./App.tsx',
    'src/components/../../secret.ts',
    'src\\..\\secret.ts',
    // Null bytes & control characters
    'src/App.tsx\u0000.png',
    'src/App\n.tsx',
    'src/App\r.tsx',
    'src/\tApp.tsx',
    '\x1b[31msrc/App.tsx',
    // Max length > 260
    `${'a/'.repeat(130)}x.ts`,
  ];

  for (const unsafe of unsafePaths) {
    assert.equal(assertSafeFilePath(unsafe), false, `Backend assertSafeFilePath must reject: ${JSON.stringify(unsafe)}`);
    assert.equal(
      isSafeWorkspaceFilePath(unsafe),
      false,
      `Frontend isSafeWorkspaceFilePath must reject: ${JSON.stringify(unsafe)}`
    );
  }

  // Exact boundary: 260 chars is allowed; 261 chars is rejected
  const exact260 = `src/${'a'.repeat(MAX_SAFE_FILE_PATH_LENGTH - 7)}.ts`;
  assert.equal(exact260.length, 260);
  assert.equal(assertSafeFilePath(exact260), true);
  assert.equal(isSafeWorkspaceFilePath(exact260), true);
  assert.equal(assertSafeFilePath(`${exact260}x`), false);
  assert.equal(isSafeWorkspaceFilePath(`${exact260}x`), false);

  // Valid nested project paths must continue to work
  const validPaths = [
    'package.json',
    'index.html',
    '.env.example',
    'src/App.tsx',
    'src/components/workspace/LeftAIPanel.tsx',
    'src/pages/[id]/index.tsx',
    'supabase/migrations/20261215_core_platform_schema.sql',
    'src/utils/foo..bar.ts',
  ];

  for (const valid of validPaths) {
    assert.equal(assertSafeFilePath(valid), true, `Backend assertSafeFilePath must accept: ${valid}`);
    assert.equal(isSafeWorkspaceFilePath(valid), true, `Frontend isSafeWorkspaceFilePath must accept: ${valid}`);
  }
});

test('FIX 3: buildProjectContextBudget drops unsafe paths and secret files before they can enter LLM context', () => {
  const { manifest, summary } = buildProjectContextBudget(
    [
      { path: 'src/App.tsx', language: 'tsx', content: 'export default function App() { return null; }' },
      { path: '.env.example', language: 'text', content: 'GEMINI_API_KEY=' },
      { path: '.env.local', language: 'text', content: 'SECRET_TOKEN=must_not_leak' },
      { path: 'credentials.json', language: 'json', content: '{"secret":"must_not_leak"}' },
      { path: '../etc/passwd', language: 'text', content: 'root:x:0:0' },
      { path: '/etc/shadow', language: 'text', content: 'shadow_secret' },
      { path: 'C:/Windows/win.ini', language: 'text', content: 'win_secret' },
      { path: 'src/bad\npath.ts', language: 'ts', content: 'ctrl_secret' },
    ],
    '.env.local'
  );

  assert.deepEqual(summary.includedFiles.sort(), ['.env.example', 'src/App.tsx']);
  assert.equal(summary.activeFilePath, null);
  assert.ok(!manifest.includes('must_not_leak'));
  assert.ok(!manifest.includes('root:x:0:0'));
  assert.ok(!manifest.includes('shadow_secret'));
  assert.ok(!manifest.includes('win_secret'));
  assert.ok(!manifest.includes('ctrl_secret'));
});

test('FIX 2 & FIX 3 API Integration: POST /api/ai/chat fails closed on unsafe files[].path, blocked secret attachments, and absolute AI operation paths while permitting valid nested paths & .env.example', async () => {
  let llmCalls = 0;
  let capturedPromptText = '';
  const historyRows: Array<Record<string, unknown>> = [];
  const nowIso = new Date().toISOString();

  const fakePlatformDb: Record<string, unknown> = {
    async getProjectById(id: string) {
      if (id !== PROJECT_ID) return null;
      return {
        id: PROJECT_ID,
        user_id: USER_ID,
        name: 'Security Route Project',
        framework: 'React + Vite',
        status: 'Draft',
      };
    },
    async listProjectsByUser() { return []; },
    async updateProjectStatus() {},
    async listFilesByProject() { return []; },
    async listAiHistoryByProject() { return historyRows; },
    async getAiHistoryById(id: string) { return historyRows.find((r) => r.id === id) ?? null; },
    async insertAiHistory(input: Record<string, unknown>) {
      const row = { id: crypto.randomUUID(), created_at: nowIso, ...input };
      historyRows.push(row);
      return row;
    },
    async updateAiHistory() { throw new Error('unused'); },
    async getProjectSettingsForAi() { return null; },
    async insertActivityLog(input: Record<string, unknown>) {
      return { id: crypto.randomUUID(), created_at: nowIso, ...input };
    },
  };

  const geminiMock = {
    interactions: {
      async create(req: { input: Array<{ content: Array<{ text: string }> }> }) {
        llmCalls += 1;
        capturedPromptText = JSON.stringify(req.input);
        return {
          async *[Symbol.asyncIterator]() {
            yield { event_type: 'interaction.created', interaction: { id: 'int_sec_1' } };
            // Emit one unsafe absolute path (/etc/passwd), one Windows drive path, and one valid nested path
            yield {
              event_type: 'step.delta',
              delta: {
                type: 'text',
                text:
                  'Updated safely.\n\n```projectforge-changes\n' +
                  JSON.stringify({
                    mode: 'edit',
                    summary: 'Mixed paths',
                    operations: [
                      { action: 'upsert', path: '/etc/passwd', language: 'text', content: 'evil' },
                      { action: 'upsert', path: 'C:\\Windows\\evil.ts', language: 'ts', content: 'evil' },
                      { action: 'upsert', path: 'src/components/ui/Badge.tsx', language: 'tsx', content: 'export const Badge = () => null;' },
                    ],
                  }) +
                  '\n```',
              },
            };
            yield {
              event_type: 'interaction.completed',
              interaction: {
                id: 'int_sec_1',
                usage: { total_input_tokens: 40, total_output_tokens: 20, total_tokens: 60 },
              },
            };
          },
        };
      },
    },
  };

  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'phase316-test-gemini-key';

  const app = createApp({
    verifyToken: async (t) =>
      t === 'valid-tok'
        ? { userId: USER_ID, email: 'sec316@projectforge.test', emailConfirmed: true }
        : null,
    resolveUserRole: async () => 'user',
    platformOps: createPlatformOpsService(fakePlatformDb as never),
    geminiClientOverride: geminiMock as never,
  });

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const base = `http://127.0.0.1:${addr.port}`;

  const postChat = (body: Record<string, unknown>) =>
    fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-tok',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify(body),
    });

  try {
    // 1. Reject unsafe files[].path payloads (traversal, Windows drive, POSIX absolute, control chars)
    for (const badPath of ['../.env', '/etc/passwd', 'C:\\Windows\\win.ini', 'src/a\nb.ts', 'file:///etc/hosts']) {
      const res = await postChat({
        projectId: PROJECT_ID,
        modelId: 'gemini-4-hydrogen',
        prompt: 'Inspect files',
        mode: 'ask',
        files: [{ path: badPath, language: 'text', content: 'x' }],
      });
      assert.equal(res.status, 400, `Expected 400 for unsafe files[].path: ${badPath}`);
      const payload = (await res.json()) as { code?: string };
      assert.equal(payload.code, 'INVALID_FILE_PATH');
    }

    // 2. Reject blocked secret attachments directly on /api/ai/chat without exposing secret content
    for (const badAtt of ['.env.local', '.env.production', 'credentials.json', 'server.pem', 'id_rsa', 'secrets.yaml']) {
      const secretMarker = 'TOP_SECRET_VALUE_SHOULD_NOT_ECHO';
      const res = await postChat({
        projectId: PROJECT_ID,
        modelId: 'gemini-4-hydrogen',
        prompt: 'Check attachment',
        mode: 'ask',
        attachments: [{ name: badAtt, mimeType: 'text/plain', content: secretMarker }],
      });
      assert.equal(res.status, 400, `Expected 400 for blocked attachment: ${badAtt}`);
      const text = await res.text();
      assert.ok(text.includes('BLOCKED_SECRET_ATTACHMENT'));
      assert.ok(!text.includes(secretMarker), 'Error response must never echo secret attachment content');
    }

    // Confirm LLM was NEVER invoked for any rejected request
    assert.equal(llmCalls, 0);

    // 3. Valid nested project paths + safe .env.example attachment succeed, AND server strips/blocks unsafe AI operations
    const okRes = await postChat({
      projectId: PROJECT_ID,
      modelId: 'gemini-4-hydrogen',
      prompt: 'Add badge component',
      mode: 'edit',
      activeFilePath: 'src/components/workspace/LeftAIPanel.tsx',
      files: [
        { path: 'src/components/workspace/LeftAIPanel.tsx', language: 'tsx', content: 'export function LeftAIPanel(){}' },
        { path: 'supabase/migrations/20261215_core_platform_schema.sql', language: 'sql', content: '-- ok' },
      ],
      attachments: [
        { name: '.env.example', mimeType: 'text/plain', content: 'SUPABASE_URL=\nGEMINI_API_KEY=\n' },
      ],
    });
    assert.equal(okRes.status, 200);
    await okRes.text();
    assert.equal(llmCalls, 1);
    assert.ok(capturedPromptText.includes('.env.example'));

    // Verify persisted assistant row rejected /etc/passwd and C:\Windows\evil.ts before normalization, keeping only valid nested path
    const savedAssistant = historyRows.find((r) => r.role === 'assistant');
    assert.ok(savedAssistant);
    assert.deepEqual(savedAssistant.changed_files, ['src/components/ui/Badge.tsx']);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});
