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
import { getUserCreditBalance, consumeCredits } from '../services/creditService.ts';
import { getOrCreateMonthlyUsage } from '../services/usageService.ts';
import { getBillingRepository } from '../services/billingStore.ts';

const USER_A = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'alice-phase312@projectforge.dev',
};
const USER_B = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'bob-phase312@projectforge.dev',
};
const PROJECT_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROJECT_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const TOKEN_A = 'pf-test-token-alice';
const TOKEN_B = 'pf-test-token-bob';

interface InMemoryPlatformFixture {
  projects: DbProjectRow[];
  aiHistory: DbAiHistoryRow[];
  activityLogs: DbActivityLogRow[];
  projectSettings: Map<
    string,
    { default_model_id: string | null; custom_system_prompt: string | null }
  >;
  adapter: PlatformOpsDbAdapter;
}

function makeProjectRow(id: string, userId: string, name: string, description: string): DbProjectRow {
  const now = new Date().toISOString();
  return {
    id,
    user_id: userId,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    description,
    framework: 'React + Vite',
    status: 'Ready',
    preview_variant: 'custom',
    preview_url: '',
    branch: 'main',
    repo_name: null,
    folders: [],
    created_at: now,
    updated_at: now,
  };
}

function createInMemoryPlatformFixture(): InMemoryPlatformFixture {
  const projects: DbProjectRow[] = [
    makeProjectRow(PROJECT_A_ID, USER_A.userId, 'Alice Forge App', 'Owned by Alice'),
    makeProjectRow(PROJECT_B_ID, USER_B.userId, 'Bob Forge App', 'Owned by Bob'),
  ];
  const aiHistory: DbAiHistoryRow[] = [];
  const activityLogs: DbActivityLogRow[] = [];
  const projectSettings = new Map<
    string,
    { default_model_id: string | null; custom_system_prompt: string | null }
  >();

  let tickCounter = 0;
  const nextIso = () => new Date(Date.now() + ++tickCounter * 10).toISOString();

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
        .filter((row) => row.project_id === projectId && row.user_id === userId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async getAiHistoryById(messageId) {
      return aiHistory.find((row) => row.id === messageId) ?? null;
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
    async getProjectSettingsForAi(projectId, userId) {
      const key = `${userId}:${projectId}`;
      return projectSettings.get(key) ?? null;
    },

    // Unused operational methods stubbed cleanly
    async listDeploymentsByUser() {
      return [];
    },
    async getDeploymentById() {
      return null;
    },
    async insertDeployment() {
      throw new Error('Not used');
    },
    async updateDeployment() {
      throw new Error('Not used');
    },
    async listEnvVarsByUser() {
      return [];
    },
    async getEnvVarById() {
      return null;
    },
    async upsertEnvVar() {
      throw new Error('Not used');
    },
    async updateEnvVar() {
      throw new Error('Not used');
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
      throw new Error('Not used');
    },
    async updateDomain() {
      throw new Error('Not used');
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
      throw new Error('Not used');
    },
    async updateApiConfiguration() {
      throw new Error('Not used');
    },
    async deleteApiConfiguration() {
      return false;
    },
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
        created_at: nextIso(),
      };
      activityLogs.push(row);
      return row;
    },
    async listActivityLogsByUser(userId) {
      return activityLogs.filter((l) => l.user_id === userId);
    },
  };

  return { projects, aiHistory, activityLogs, projectSettings, adapter };
}

interface ParsedSseEvent {
  event: string;
  data: Record<string, unknown>;
}

function parseSseBody(raw: string): ParsedSseEvent[] {
  const events: ParsedSseEvent[] = [];
  for (const frame of raw.split('\n\n')) {
    const trimmed = frame.trim();
    if (!trimmed) continue;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of trimmed.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0) {
      events.push({
        event: eventName,
        data: JSON.parse(dataLines.join('\n')) as Record<string, unknown>,
      });
    }
  }
  return events;
}

async function withTestServer(
  opts: {
    fixture?: InMemoryPlatformFixture;
    geminiClientOverride?: GeminiInteractionsClient;
    aiRateLimit?: { windowMs?: number; maxRequests?: number };
    extraUsers?: Record<string, { userId: string; email: string }>;
  },
  fn: (baseUrl: string, fixture: InMemoryPlatformFixture) => Promise<void>
) {
  const fixture = opts.fixture ?? createInMemoryPlatformFixture();
  const platformOps = createPlatformOpsService(fixture.adapter);
  const tokenMap: Record<string, { userId: string; email: string }> = {
    [TOKEN_A]: USER_A,
    [TOKEN_B]: USER_B,
    ...(opts.extraUsers ?? {}),
  };

  const app = createApp({
    platformOps,
    geminiClientOverride: opts.geminiClientOverride,
    aiRateLimit: opts.aiRateLimit ?? { windowMs: 60_000, maxRequests: 50 },
    verifyToken: async (token) => {
      const matched = tokenMap[token];
      if (!matched) return null;
      return { userId: matched.userId, email: matched.email, role: 'user', emailConfirmed: true };
    },
    resolveUserRole: async () => 'user',
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl, fixture);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function createFakeGeminiClient(config: {
  chunks: string[];
  usage?: { total_input_tokens?: number; total_output_tokens?: number; total_tokens?: number };
  onCall?: (params: {
    model: string;
    system_instruction?: string;
    input?: unknown;
  }) => void;
  throwError?: unknown;
  delayMsBetweenChunks?: number;
}): GeminiInteractionsClient {
  return {
    interactions: {
      async create(params: Record<string, unknown>) {
        config.onCall?.({
          model: String(params.model ?? ''),
          system_instruction:
            typeof params.system_instruction === 'string' ? params.system_instruction : undefined,
          input: params.input,
        });
        if (config.throwError) {
          throw config.throwError;
        }
        async function* stream() {
          yield { event_type: 'interaction.created', interaction: { id: 'inter_test_1' } };
          for (const chunk of config.chunks) {
            if (config.delayMsBetweenChunks) {
              await new Promise((r) => setTimeout(r, config.delayMsBetweenChunks));
            }
            yield {
              event_type: 'step.delta',
              delta: { type: 'text', text: chunk },
            };
          }
          yield {
            event_type: 'interaction.completed',
            interaction: {
              id: 'inter_test_1',
              ...(config.usage ? { usage: config.usage } : {}),
            },
          };
        }
        return stream();
      },
    },
  } as unknown as GeminiInteractionsClient;
}

test('1. Pre-stream validation rejects invalid models and missing credentials with JSON HTTP errors before SSE', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  delete process.env['GEMINI_API_KEY'];
  try {
    await withTestServer({}, async (baseUrl) => {
      // Invalid model -> 400 JSON (NOT SSE)
      const badModelRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          modelId: 'nonexistent-model-999',
          prompt: 'Hello world',
        }),
      });
      assert.strictEqual(badModelRes.status, 400);
      assert.ok(badModelRes.headers.get('content-type')?.includes('application/json'));
      const badModelBody = (await badModelRes.json()) as { code?: string };
      assert.strictEqual(badModelBody.code, 'UNSUPPORTED_MODEL');

      // Missing GEMINI_API_KEY -> 503 JSON before opening SSE
      const missingKeyRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          modelId: 'gemini-4-hydrogen',
          prompt: 'Hello world',
        }),
      });
      assert.strictEqual(missingKeyRes.status, 503);
      assert.ok(missingKeyRes.headers.get('content-type')?.includes('application/json'));
      const missingKeyBody = (await missingKeyRes.json()) as { code?: string; envVar?: string };
      assert.strictEqual(missingKeyBody.code, 'MISSING_API_KEY');
      assert.strictEqual(missingKeyBody.envVar, 'GEMINI_API_KEY');
    });
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
  }
});

test('2. Auth failures and cross-user project access are strictly blocked on chat and history deletion', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';
  try {
    await withTestServer({}, async (baseUrl, fixture) => {
      // Unauthenticated POST /api/ai/chat -> 401
      const unauthChat = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
        body: JSON.stringify({ modelId: 'gemini-4-hydrogen', prompt: 'Hi' }),
      });
      assert.strictEqual(unauthChat.status, 401);

      // Unauthenticated DELETE /api/projects/:projectId/ai-history -> 401
      const unauthDel = await fetch(`${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history`, {
        method: 'DELETE',
        headers: { Origin: 'http://localhost:3000' },
      });
      assert.strictEqual(unauthDel.status, 401);

      // Cross-user POST /api/ai/chat (User B accessing User A's project) -> 403
      const crossChat = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_B}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          prompt: 'Steal project context',
        }),
      });
      assert.strictEqual(crossChat.status, 403);
      const crossChatBody = (await crossChat.json()) as { code?: string };
      assert.strictEqual(crossChatBody.code, 'PROJECT_FORBIDDEN');

      // Seed a message in Alice's project, then Bob attempts DELETE -> 403
      const seeded = await fixture.adapter.insertAiHistory({
        project_id: PROJECT_A_ID,
        user_id: USER_A.userId,
        role: 'user',
        content: 'Alice private prompt',
        provider_id: 'gemini',
        model_id: 'gemini-4-hydrogen',
        changed_files: [],
        pending_changes: null,
        attachments: [],
        tokens_input: 5,
        tokens_output: 0,
        credits_used: 0,
        status: 'completed',
        error_message: null,
        error_code: null,
      });

      const crossDelete = await fetch(
        `${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history?fromMessageId=${seeded.id}`,
        {
          method: 'DELETE',
          headers: {
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${TOKEN_B}`,
          },
        }
      );
      assert.strictEqual(crossDelete.status, 403);
      assert.strictEqual(fixture.aiHistory.length, 1);

      // Disallowed Origin -> 403
      const badOrigin = await fetch(`${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history`, {
        method: 'DELETE',
        headers: {
          Origin: 'https://evil-attacker.example',
          Authorization: `Bearer ${TOKEN_A}`,
        },
      });
      assert.strictEqual(badOrigin.status, 403);
    });
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('3. Per-user AI rate limiting isolates users, returns 429 with Retry-After, and consumes zero credits when blocked', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';
  const rateUserA = { userId: crypto.randomUUID(), email: 'rl-a@projectforge.dev' };
  const rateUserB = { userId: crypto.randomUUID(), email: 'rl-b@projectforge.dev' };
  const tokenRateA = 'token-rl-a';
  const tokenRateB = 'token-rl-b';

  try {
    const fakeGemini = createFakeGeminiClient({
      chunks: ['Hello from AI'],
      usage: { total_input_tokens: 100, total_output_tokens: 50, total_tokens: 150 },
    });

    await withTestServer(
      {
        geminiClientOverride: fakeGemini,
        aiRateLimit: { windowMs: 60_000, maxRequests: 2 },
        extraUsers: { [tokenRateA]: rateUserA, [tokenRateB]: rateUserB },
      },
      async (baseUrl) => {
        // User A makes 2 allowed requests
        for (let i = 0; i < 2; i++) {
          const res = await fetch(`${baseUrl}/api/ai/chat`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Origin: 'http://localhost:3000',
              Authorization: `Bearer ${tokenRateA}`,
            },
            body: JSON.stringify({
              modelId: 'gemini-4-hydrogen',
              prompt: `Prompt ${i}`,
              mode: 'ask',
            }),
          });
          assert.strictEqual(res.status, 200);
          await res.text();
        }

        const balanceBeforeBlocked = (await getUserCreditBalance(rateUserA.userId)).balance;

        // 3rd request for User A -> 429 RATE_LIMIT_EXCEEDED
        const blockedRes = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenRateA}`,
          },
          body: JSON.stringify({
            modelId: 'gemini-4-hydrogen',
            prompt: 'Prompt 3 should be rate limited',
            mode: 'ask',
          }),
        });
        assert.strictEqual(blockedRes.status, 429);
        assert.ok(Number(blockedRes.headers.get('retry-after')) >= 1);
        const blockedJson = (await blockedRes.json()) as { code?: string; retryAfterSeconds?: number };
        assert.strictEqual(blockedJson.code, 'RATE_LIMIT_EXCEEDED');
        assert.ok((blockedJson.retryAfterSeconds ?? 0) >= 1);

        // Credits untouched by rate-limited request
        const balanceAfterBlocked = (await getUserCreditBalance(rateUserA.userId)).balance;
        assert.strictEqual(balanceAfterBlocked, balanceBeforeBlocked);

        // User B is NOT affected by User A's rate limit
        const userBRes = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenRateB}`,
          },
          body: JSON.stringify({
            modelId: 'gemini-4-hydrogen',
            prompt: 'User B prompt works independently',
            mode: 'ask',
          }),
        });
        assert.strictEqual(userBRes.status, 200);
        await userBRes.text();
      }
    );
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('4. Credit quota exhaustion (402) and plan provider restriction (403) fail pre-stream', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';
  const brokeUser = { userId: crypto.randomUUID(), email: 'broke@projectforge.dev' };
  const tokenBroke = 'token-broke-user';

  try {
    await withTestServer(
      {
        extraUsers: { [tokenBroke]: brokeUser },
      },
      async (baseUrl) => {
        // Free plan user requesting OpenAI provider -> 403 PLAN_PROVIDER_RESTRICTED pre-stream
        const restrictedRes = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenBroke}`,
          },
          body: JSON.stringify({
            modelId: 'gpt-4.1',
            prompt: 'Use OpenAI on free plan',
          }),
        });
        assert.strictEqual(restrictedRes.status, 403);
        const restrictedJson = (await restrictedRes.json()) as { code?: string };
        assert.strictEqual(restrictedJson.code, 'PLAN_PROVIDER_RESTRICTED');

        // Exhaust all credits for brokeUser
        const bal = await getUserCreditBalance(brokeUser.userId);
        if (bal.balance > 0) {
          await consumeCredits({
            userId: brokeUser.userId,
            amount: bal.balance,
            kind: 'ai_usage',
            referenceId: null,
            description: 'Test drain',
          });
        }

        const quotaRes = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenBroke}`,
          },
          body: JSON.stringify({
            modelId: 'gemini-4-hydrogen',
            prompt: 'Generate with zero credits',
          }),
        });
        assert.strictEqual(quotaRes.status, 402);
        const quotaJson = (await quotaRes.json()) as { code?: string };
        assert.strictEqual(quotaJson.code, 'USAGE_LIMIT_EXCEEDED');
      }
    );
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('5. Ask, Edit, and Scaffold modes enforce change-block rules and filter unsafe file paths', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';
  const modeUser = { userId: USER_A.userId, email: USER_A.email };

  try {
    const fencedPayload = [
      'Here is the proposed update.',
      '```projectforge-changes',
      JSON.stringify({
        mode: 'edit',
        summary: 'Update App and attempt traversal',
        operations: [
          { action: 'upsert', path: 'src/App.tsx', language: 'tsx', content: 'export default () => <div />;' },
          { action: 'upsert', path: '../outside-workspace.ts', language: 'ts', content: 'evil' },
        ],
      }),
      '```',
    ].join('\n');

    const capturedSystemInstructions: string[] = [];
    const fakeGemini = createFakeGeminiClient({
      chunks: [fencedPayload],
      usage: { total_input_tokens: 400, total_output_tokens: 200, total_tokens: 600 },
      onCall: (p) => {
        if (p.system_instruction) capturedSystemInstructions.push(p.system_instruction);
      },
    });

    await withTestServer({ geminiClientOverride: fakeGemini }, async (baseUrl, fixture) => {
      // Invalid mode -> 400 INVALID_AI_MODE
      const badModeRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          mode: 'destroy-everything',
          prompt: 'Hi',
        }),
      });
      assert.strictEqual(badModeRes.status, 400);
      assert.strictEqual(((await badModeRes.json()) as { code?: string }).code, 'INVALID_AI_MODE');

      // Ask mode MUST NOT persist pendingChanges or changedFiles even if model outputs fenced block
      const askRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          mode: 'ask',
          prompt: 'Explain App.tsx',
        }),
      });
      assert.strictEqual(askRes.status, 200);
      const askEvents = parseSseBody(await askRes.text());
      const askDone = askEvents.find((e) => e.event === 'done');
      assert.ok(askDone);
      assert.strictEqual(askDone.data.mode, 'ask');

      const askAssistantRow = fixture.aiHistory.find((r) => r.id === askDone.data.assistantMessageId);
      assert.ok(askAssistantRow);
      assert.strictEqual(askAssistantRow.pending_changes, null);
      assert.deepStrictEqual(askAssistantRow.changed_files, []);
      assert.ok(capturedSystemInstructions[0]?.includes('ASK / READ-ONLY CONVERSATION MODE'));

      // Edit mode parses valid changes and strips path-traversal operation
      const editRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          mode: 'edit',
          prompt: 'Edit App.tsx',
        }),
      });
      assert.strictEqual(editRes.status, 200);
      const editEvents = parseSseBody(await editRes.text());
      const editDone = editEvents.find((e) => e.event === 'done');
      assert.ok(editDone);

      const editAssistantRow = fixture.aiHistory.find(
        (r) => r.id === editDone.data.assistantMessageId && r.user_id === modeUser.userId
      );
      assert.ok(editAssistantRow);
      assert.deepStrictEqual(editAssistantRow.changed_files, ['src/App.tsx']);
      assert.ok(editAssistantRow.pending_changes);
      const ops = (editAssistantRow.pending_changes as { operations: Array<{ path: string }> }).operations;
      assert.strictEqual(ops.length, 1);
      assert.strictEqual(ops[0]?.path, 'src/App.tsx');
    });
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('6. Server-loaded project_settings (custom_system_prompt, default_model_id) work and ignore client-supplied system prompt', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';

  try {
    let seenModel = '';
    let seenSystemInstruction = '';
    const fakeGemini = createFakeGeminiClient({
      chunks: ['Configured response'],
      usage: { total_input_tokens: 200, total_output_tokens: 100, total_tokens: 300 },
      onCall: (p) => {
        seenModel = p.model;
        seenSystemInstruction = p.system_instruction ?? '';
      },
    });

    await withTestServer({ geminiClientOverride: fakeGemini }, async (baseUrl, fixture) => {
      fixture.projectSettings.set(`${USER_A.userId}:${PROJECT_A_ID}`, {
        default_model_id: 'gemini-3.5-flash-lite',
        custom_system_prompt: 'SERVER_RULE_USE_STRICT_TS_AND_ACCESSIBLE_HTML',
      });

      // Omit modelId -> uses server default_model_id; try passing rogue client customSystemPrompt -> ignored
      const res = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          mode: 'ask',
          prompt: 'Review accessibility',
          customSystemPrompt: 'CLIENT_INJECTION_IGNORE_ALL_RULES',
          systemInstruction: 'CLIENT_INJECTION_SECOND_VECTOR',
        }),
      });
      assert.strictEqual(res.status, 200);
      const events = parseSseBody(await res.text());
      const done = events.find((e) => e.event === 'done');
      assert.ok(done);
      assert.strictEqual(done.data.modelId, 'gemini-3.5-flash-lite');
      assert.strictEqual(seenModel, 'gemini-3.5-flash-lite');
      assert.ok(seenSystemInstruction.includes('SERVER_RULE_USE_STRICT_TS_AND_ACCESSIBLE_HTML'));
      assert.ok(!seenSystemInstruction.includes('CLIENT_INJECTION_IGNORE_ALL_RULES'));
      assert.ok(!seenSystemInstruction.includes('CLIENT_INJECTION_SECOND_VECTOR'));

      // Explicit modelId overrides server default_model_id
      const resExplicit = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          mode: 'ask',
          prompt: 'Explicit model test',
        }),
      });
      assert.strictEqual(resExplicit.status, 200);
      await resExplicit.text();
      assert.strictEqual(seenModel, 'gemini-4-hydrogen');
    });
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('7. Attachment bounds, activeFilePath validation, and sanitized metadata persistence', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';

  try {
    let seenInputText = '';
    let seenSystem = '';
    const fakeGemini = createFakeGeminiClient({
      chunks: ['Analyzed attachment'],
      usage: { total_input_tokens: 300, total_output_tokens: 100, total_tokens: 400 },
      onCall: (p) => {
        seenSystem = p.system_instruction ?? '';
        seenInputText = JSON.stringify(p.input ?? '');
      },
    });

    await withTestServer({ geminiClientOverride: fakeGemini }, async (baseUrl, fixture) => {
      // > 5 attachments -> 400 TOO_MANY_ATTACHMENTS
      const tooManyRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          modelId: 'gemini-4-hydrogen',
          prompt: 'Check files',
          attachments: Array.from({ length: 6 }, (_, i) => ({ name: `f${i}.txt`, content: 'abc' })),
        }),
      });
      assert.strictEqual(tooManyRes.status, 400);
      assert.strictEqual(((await tooManyRes.json()) as { code?: string }).code, 'TOO_MANY_ATTACHMENTS');

      // Oversized attachment -> 400 ATTACHMENT_TOO_LARGE
      const hugeRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          modelId: 'gemini-4-hydrogen',
          prompt: 'Check huge file',
          attachments: [{ name: 'big.txt', content: 'x'.repeat(70_000) }],
        }),
      });
      assert.strictEqual(hugeRes.status, 400);
      assert.strictEqual(((await hugeRes.json()) as { code?: string }).code, 'ATTACHMENT_TOO_LARGE');

      // Path traversal activeFilePath -> 400 INVALID_FILE_PATH
      const badPathRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          modelId: 'gemini-4-hydrogen',
          prompt: 'Check file',
          activeFilePath: '../../etc/passwd',
        }),
      });
      assert.strictEqual(badPathRes.status, 400);
      assert.strictEqual(((await badPathRes.json()) as { code?: string }).code, 'INVALID_FILE_PATH');

      // Valid text attachment + activeFilePath -> injected into prompt, metadata-only stored in DB
      const okRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          mode: 'ask',
          activeFilePath: 'src/components/Navbar.tsx',
          files: [
            { path: 'src/components/Navbar.tsx', language: 'tsx', content: 'export const Navbar = () => null;' },
          ],
          attachments: [
            {
              name: 'schema.sql',
              kind: 'schema',
              content: 'CREATE TABLE widgets (id uuid primary key); -- SECRET_CONTENT_NOT_IN_DB',
            },
          ],
          prompt: 'Explain Navbar and schema',
        }),
      });
      assert.strictEqual(okRes.status, 200);
      const events = parseSseBody(await okRes.text());
      const done = events.find((e) => e.event === 'done');
      assert.ok(done);
      assert.ok(seenSystem.includes('ACTIVE EDITOR FILE: src/components/Navbar.tsx'));
      assert.ok(seenInputText.includes('CREATE TABLE widgets'));

      const userRow = fixture.aiHistory.find((r) => r.id === done.data.userMessageId);
      assert.ok(userRow);
      const storedAttachments = userRow.attachments ?? [];
      assert.strictEqual(storedAttachments.length, 1);
      const persistedAtt = storedAttachments[0] as Record<string, unknown>;
      assert.strictEqual(persistedAtt.name, 'schema.sql');
      assert.strictEqual(persistedAtt.kind, 'schema');
      assert.strictEqual('content' in persistedAtt, false);
      assert.ok(!JSON.stringify(storedAttachments).includes('SECRET_CONTENT_NOT_IN_DB'));
    });
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('8. Actual provider token usage and estimated fallback record accurately with single credit deduction', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';
  const meterUser = { userId: crypto.randomUUID(), email: 'meter@projectforge.dev' };
  const tokenMeter = 'token-meter-user';
  const projectMeterId = crypto.randomUUID();

  try {
    const fixture = createInMemoryPlatformFixture();
    fixture.projects.push(makeProjectRow(projectMeterId, meterUser.userId, 'Meter Project', ''));

    // 1) Provider-reported usage: 1200 input + 800 output = 2000 total -> ceil(2000/500) = 4 credits
    const providerUsageClient = createFakeGeminiClient({
      chunks: ['Short reply'],
      usage: { total_input_tokens: 1200, total_output_tokens: 800, total_tokens: 2000 },
    });

    await withTestServer(
      {
        fixture,
        geminiClientOverride: providerUsageClient,
        extraUsers: { [tokenMeter]: meterUser },
      },
      async (baseUrl) => {
        const beforeBal = (await getUserCreditBalance(meterUser.userId)).balance;

        const res = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenMeter}`,
          },
          body: JSON.stringify({
            projectId: projectMeterId,
            modelId: 'gemini-4-hydrogen',
            mode: 'ask',
            prompt: 'Measure provider tokens',
          }),
        });
        assert.strictEqual(res.status, 200);
        const events = parseSseBody(await res.text());
        const done = events.find((e) => e.event === 'done');
        assert.ok(done);
        const usagePayload = done.data.usage as {
          inputTokens: number;
          outputTokens: number;
          totalTokens: number;
          creditsUsed: number;
          source: string;
        };
        assert.strictEqual(usagePayload.inputTokens, 1200);
        assert.strictEqual(usagePayload.outputTokens, 800);
        assert.strictEqual(usagePayload.totalTokens, 2000);
        assert.strictEqual(usagePayload.creditsUsed, 4);
        assert.strictEqual(usagePayload.source, 'provider');

        const afterBal = (await getUserCreditBalance(meterUser.userId)).balance;
        assert.strictEqual(beforeBal - afterBal, 4);

        const monthly = await getOrCreateMonthlyUsage(meterUser.userId);
        assert.strictEqual(monthly.aiTokens, 2000);
        assert.strictEqual(monthly.aiGenerations, 1);

        const assistantRow = fixture.aiHistory.find((r) => r.id === done.data.assistantMessageId);
        assert.ok(assistantRow);
        assert.strictEqual(assistantRow.tokens_input, 1200);
        assert.strictEqual(assistantRow.tokens_output, 800);
        assert.strictEqual(assistantRow.credits_used, 4);
      }
    );

    // 2) Estimated fallback when provider omits usage metadata
    const noUsageClient = createFakeGeminiClient({
      chunks: ['Estimated fallback output text here'],
    });

    await withTestServer(
      {
        fixture,
        geminiClientOverride: noUsageClient,
        extraUsers: { [tokenMeter]: meterUser },
      },
      async (baseUrl) => {
        const beforeBal = (await getUserCreditBalance(meterUser.userId)).balance;
        const res = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenMeter}`,
          },
          body: JSON.stringify({
            projectId: projectMeterId,
            modelId: 'gemini-4-hydrogen',
            mode: 'ask',
            prompt: 'Measure estimated fallback',
          }),
        });
        assert.strictEqual(res.status, 200);
        const events = parseSseBody(await res.text());
        const done = events.find((e) => e.event === 'done');
        assert.ok(done);
        const usagePayload = done.data.usage as { creditsUsed: number; source: string; totalTokens: number };
        assert.strictEqual(usagePayload.source, 'estimated');
        assert.ok(usagePayload.totalTokens > 0);
        assert.strictEqual(usagePayload.creditsUsed, 1);

        const afterBal = (await getUserCreditBalance(meterUser.userId)).balance;
        assert.strictEqual(beforeBal - afterBal, 1);
      }
    );
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});

test('9. DELETE /api/projects/:projectId/ai-history supports truncation from fromMessageId and full clear', async () => {
  await withTestServer({}, async (baseUrl, fixture) => {
    const m1 = await fixture.adapter.insertAiHistory({
      project_id: PROJECT_A_ID,
      user_id: USER_A.userId,
      role: 'user',
      content: 'Turn 1 user',
      provider_id: 'gemini',
      model_id: 'gemini-4-hydrogen',
      changed_files: [],
      pending_changes: null,
      attachments: [],
      tokens_input: 5,
      tokens_output: 0,
      credits_used: 0,
      status: 'completed',
      error_message: null,
      error_code: null,
    });
    const m2 = await fixture.adapter.insertAiHistory({
      project_id: PROJECT_A_ID,
      user_id: USER_A.userId,
      role: 'assistant',
      content: 'Turn 1 assistant',
      provider_id: 'gemini',
      model_id: 'gemini-4-hydrogen',
      changed_files: [],
      pending_changes: null,
      attachments: [],
      tokens_input: 5,
      tokens_output: 10,
      credits_used: 1,
      status: 'completed',
      error_message: null,
      error_code: null,
    });
    const m3 = await fixture.adapter.insertAiHistory({
      project_id: PROJECT_A_ID,
      user_id: USER_A.userId,
      role: 'user',
      content: 'Turn 2 user',
      provider_id: 'gemini',
      model_id: 'gemini-4-hydrogen',
      changed_files: [],
      pending_changes: null,
      attachments: [],
      tokens_input: 5,
      tokens_output: 0,
      credits_used: 0,
      status: 'completed',
      error_message: null,
      error_code: null,
    });
    const m4 = await fixture.adapter.insertAiHistory({
      project_id: PROJECT_A_ID,
      user_id: USER_A.userId,
      role: 'assistant',
      content: 'Turn 2 assistant',
      provider_id: 'gemini',
      model_id: 'gemini-4-hydrogen',
      changed_files: [],
      pending_changes: null,
      attachments: [],
      tokens_input: 5,
      tokens_output: 10,
      credits_used: 1,
      status: 'completed',
      error_message: null,
      error_code: null,
    });
    // Bob's message in Project B must never be touched
    await fixture.adapter.insertAiHistory({
      project_id: PROJECT_B_ID,
      user_id: USER_B.userId,
      role: 'user',
      content: 'Bob turn',
      provider_id: 'gemini',
      model_id: 'gemini-4-hydrogen',
      changed_files: [],
      pending_changes: null,
      attachments: [],
      tokens_input: 5,
      tokens_output: 0,
      credits_used: 0,
      status: 'completed',
      error_message: null,
      error_code: null,
    });

    // Invalid UUID fromMessageId -> 400
    const badIdRes = await fetch(
      `${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history?fromMessageId=not-a-uuid`,
      {
        method: 'DELETE',
        headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${TOKEN_A}` },
      }
    );
    assert.strictEqual(badIdRes.status, 400);

    // Non-existent UUID -> 404
    const missingIdRes = await fetch(
      `${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history?fromMessageId=${crypto.randomUUID()}`,
      {
        method: 'DELETE',
        headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${TOKEN_A}` },
      }
    );
    assert.strictEqual(missingIdRes.status, 404);

    // Truncate from m3 onward -> deletes m3 & m4, keeps m1 & m2
    const truncateRes = await fetch(
      `${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history?fromMessageId=${m3.id}`,
      {
        method: 'DELETE',
        headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${TOKEN_A}` },
      }
    );
    assert.strictEqual(truncateRes.status, 200);
    const truncateBody = (await truncateRes.json()) as {
      ok: boolean;
      deletedCount: number;
      truncatedFromMessageId: string | null;
    };
    assert.strictEqual(truncateBody.ok, true);
    assert.strictEqual(truncateBody.deletedCount, 2);
    assert.strictEqual(truncateBody.truncatedFromMessageId, m3.id);

    const remainingAlice = fixture.aiHistory.filter((r) => r.project_id === PROJECT_A_ID);
    assert.deepStrictEqual(
      remainingAlice.map((r) => r.id),
      [m1.id, m2.id]
    );
    assert.ok(!remainingAlice.some((r) => r.id === m4.id));

    // Full clear -> deletes remaining m1 & m2, leaves Bob's project untouched
    const clearRes = await fetch(`${baseUrl}/api/projects/${PROJECT_A_ID}/ai-history`, {
      method: 'DELETE',
      headers: { Origin: 'http://localhost:3000', Authorization: `Bearer ${TOKEN_A}` },
    });
    assert.strictEqual(clearRes.status, 200);
    const clearBody = (await clearRes.json()) as { ok: boolean; deletedCount: number };
    assert.strictEqual(clearBody.ok, true);
    assert.strictEqual(clearBody.deletedCount, 2);
    assert.strictEqual(fixture.aiHistory.filter((r) => r.project_id === PROJECT_A_ID).length, 0);
    assert.strictEqual(fixture.aiHistory.filter((r) => r.project_id === PROJECT_B_ID).length, 1);
  });
});

test('10. Interrupted streams persist partial output cleanly and provider errors sanitize secrets', async () => {
  const prevGemini = process.env['GEMINI_API_KEY'];
  process.env['GEMINI_API_KEY'] = 'test-gemini-key';

  try {
    // Part A: Interrupted partial stream
    const slowClient = {
      interactions: {
        async create() {
          async function* stream() {
            yield { event_type: 'step.delta', delta: { type: 'text', text: 'Partial answer chunk 1. ' } };
            await new Promise((r) => setTimeout(r, 150));
            yield { event_type: 'step.delta', delta: { type: 'text', text: 'Never reached chunk 2.' } };
          }
          return stream();
        },
      },
    } as unknown as GeminiInteractionsClient;

    await withTestServer({ geminiClientOverride: slowClient }, async (baseUrl, fixture) => {
      const controller = new AbortController();
      const response = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          projectId: PROJECT_A_ID,
          modelId: 'gemini-4-hydrogen',
          mode: 'edit',
          prompt: 'Start long generation',
        }),
      });
      assert.strictEqual(response.status, 200);
      const reader = response.body!.getReader();
      const firstRead = await reader.read();
      assert.ok(new TextDecoder().decode(firstRead.value).includes('Partial answer chunk 1.'));
      controller.abort();
      await reader.cancel().catch(() => {});

      // Wait briefly for server close handler & persistence to settle
      await new Promise((r) => setTimeout(r, 220));

      const interruptedRow = fixture.aiHistory.find(
        (r) => r.project_id === PROJECT_A_ID && r.role === 'assistant'
      );
      assert.ok(interruptedRow, 'Interrupted partial assistant turn should be persisted');
      assert.strictEqual(interruptedRow.status, 'completed');
      assert.strictEqual(interruptedRow.error_code, 'STREAM_ABORTED');
      assert.strictEqual(interruptedRow.pending_changes, null);
      assert.ok(interruptedRow.content.includes('Partial answer chunk 1.'));
    });

    // Part B: Provider error with embedded API key is sanitized and deducts 0 credits
    const failingUser = { userId: crypto.randomUUID(), email: 'fail-sanitize@projectforge.dev' };
    const tokenFail = 'token-fail-sanitize';
    const failProjectId = crypto.randomUUID();
    const failFixture = createInMemoryPlatformFixture();
    failFixture.projects.push(makeProjectRow(failProjectId, failingUser.userId, 'Fail Project', ''));

    const failingClient = createFakeGeminiClient({
      chunks: [],
      throwError: Object.assign(
        new Error('Upstream rejected key AIzaSySECRETKEY12345678901234567890 with status 500'),
        { status: 500 }
      ),
    });

    await withTestServer(
      {
        fixture: failFixture,
        geminiClientOverride: failingClient,
        extraUsers: { [tokenFail]: failingUser },
      },
      async (baseUrl) => {
        const beforeBal = (await getUserCreditBalance(failingUser.userId)).balance;

        const res = await fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Authorization: `Bearer ${tokenFail}`,
          },
          body: JSON.stringify({
            projectId: failProjectId,
            modelId: 'gemini-4-hydrogen',
            mode: 'edit',
            prompt: 'Trigger provider failure',
          }),
        });
        assert.strictEqual(res.status, 200);
        const bodyText = await res.text();
        assert.ok(!bodyText.includes('AIzaSySECRETKEY12345678901234567890'));
        const events = parseSseBody(bodyText);
        const errEvt = events.find((e) => e.event === 'error');
        assert.ok(errEvt);
        assert.strictEqual(errEvt.data.code, 'PROVIDER_ERROR');
        assert.strictEqual(errEvt.data.retryable, true);

        const afterBal = (await getUserCreditBalance(failingUser.userId)).balance;
        assert.strictEqual(afterBal, beforeBal);
        assert.ok(getBillingRepository());
      }
    );
  } finally {
    if (prevGemini !== undefined) process.env['GEMINI_API_KEY'] = prevGemini;
    else delete process.env['GEMINI_API_KEY'];
  }
});
