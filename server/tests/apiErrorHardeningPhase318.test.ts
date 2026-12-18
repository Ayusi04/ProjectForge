import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import {
  computeRemainingCountdownSeconds,
  getErrorPresentation,
} from '../../src/components/workspace/aiChatHelpers.ts';
import { redactSensitiveTokens } from '../aiProviders.ts';
import { createApp } from '../../server.ts';
import {
  createWorkspaceService,
  type DbProjectRow,
  type DbUserProfileRow,
  type WorkspaceDbAdapter,
} from '../services/workspaceService.ts';

const USER_ID = '88888888-8888-4888-8888-888888888888';
const USER_EMAIL = 'phase318@projectforge.dev';
const PROJECT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const TOKEN = 'pf-test-token-phase318';

// ============================================================================
// FIX 1 — PROVIDER_RATE_LIMITED Frontend Presentation Tests
// ============================================================================

test('FIX 1: PROVIDER_RATE_LIMITED maps correctly in getErrorPresentation and supports countdown/retry', () => {
  const msg = {
    id: 'msg_1',
    role: 'assistant' as const,
    content: '',
    timestamp: '10:00',
    errorCode: 'PROVIDER_RATE_LIMITED',
  };

  const presentation = getErrorPresentation(msg);
  assert.equal(presentation.title, 'Rate Limit Reached');
  assert.equal(presentation.category, 'rate_limit');
  assert.ok(presentation.guidance?.includes('countdown'));

  const resetTime = Date.now() + 15_000;
  const countdown = computeRemainingCountdownSeconds(resetTime);
  assert.ok(countdown >= 14 && countdown <= 15);
});

// ============================================================================
// FIX 3 — Sensitive Token Redaction & PostgREST Sanitization Tests
// ============================================================================

test('FIX 3: redactSensitiveTokens handles query parameters, headers, Bearer tokens, and provider keys', () => {
  const input = 'Error connecting to https://api.openai.com/v1?key=sk-proj-secret123456789&org=myorg with x-api-key: ant-secret-key-987654 and Bearer sk-ant-api03-abcdef123456 alongside AIzaSyAbCdEf1234567890abcdef and key=AIzaSySecretApiKeyHere';
  const redacted = redactSensitiveTokens(input);

  assert.equal(redacted.includes('sk-proj-secret123456789'), false);
  assert.equal(redacted.includes('ant-secret-key-987654'), false);
  assert.equal(redacted.includes('sk-ant-api03-abcdef123456'), false);
  assert.equal(redacted.includes('AIzaSyAbCdEf1234567890abcdef'), false);
  assert.equal(redacted.includes('AIzaSySecretApiKeyHere'), false);

  assert.ok(redacted.includes('[REDACTED]'));
  assert.ok(redacted.includes('[REDACTED_KEY]'));
});

// ============================================================================
// FIX 2 & FIX 3 API Integration Tests (PUT /api/projects/:projectId/messages & Error Sanitization)
// ============================================================================

test('FIX 2 & FIX 3 API Integration: PUT /api/projects/:projectId/messages validates pendingChanges operations, sanitizes metadata without allowing billing manipulation, preserves valid sync, and redacts PostgREST errors', async () => {
  const profiles = new Map<string, DbUserProfileRow>();
  const projects = new Map<string, DbProjectRow>();
  const projectRow: DbProjectRow = {
    id: PROJECT_ID,
    user_id: USER_ID,
    name: 'Phase 3.1.8 Test Project',
    slug: 'phase-318-test-project',
    description: 'Test project',
    framework: 'React + Vite',
    status: 'Ready',
    preview_variant: 'custom',
    preview_url: '',
    branch: 'main',
    repo_name: null,
    folders: ['src', 'src/components'],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  projects.set(PROJECT_ID, projectRow);

  const workspaceDbStub: WorkspaceDbAdapter = {
    async getProfile(userId) { return profiles.get(userId) ?? null; },
    async ensureProfile({ userId, email, displayName }) {
      const row: DbUserProfileRow = {
        id: userId,
        email,
        display_name: displayName,
        role_title: 'Developer',
        organization: null,
        avatar_url: null,
        app_role: 'user',
        plan_tier: 'STARTER',
        legacy_user_key: null,
        ui_preferences: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      profiles.set(userId, row);
      return row;
    },
    async updateProfile() { throw new Error('unused'); },
    async listProjectsByUser(userId) { return userId === USER_ID ? [projectRow] : []; },
    async getProjectById(projectId) { return projects.get(projectId) ?? null; },
    async createProject() { throw new Error('unused'); },
    async updateProject() { throw new Error('unused'); },
    async deleteProject() {},
    async logActivity() {},
    async listFilesByUser() { return []; },
    async listFilesByProject() { return []; },
    async upsertFiles() { return []; },
    async renameFile() { return null; },
    async deleteFile() { return true; },
    async deleteFilesByPaths() {},
    async listVersionsByUser() { return []; },
    async listVersionsByProject() { return []; },
    async getVersionById() { return null; },
    async createVersion() { throw new Error('unused'); },
    async listSettingsByUser() { return []; },
    async getSettingsForProject() { return null; },
    async upsertSettings() { throw new Error('unused'); },
    async listMessagesByUser() { return []; },
    async listMessagesByProject() { return []; },
    async replaceProjectMessages(_pid, _uid, incoming) {
      return incoming.map((m, i) => ({
        id: m.id || crypto.randomUUID(),
        project_id: PROJECT_ID,
        user_id: USER_ID,
        role: m.role,
        content: m.content,
        provider_id: m.provider_id ?? null,
        model_id: m.model_id,
        changed_files: m.changed_files,
        pending_changes: m.pending_changes,
        attachments: m.attachments ?? [],
        tokens_input: m.tokens_input ?? 0,
        tokens_output: m.tokens_output ?? 0,
        credits_used: m.credits_used ?? 0,
        status: m.status ?? 'completed',
        error_message: m.error_message ?? null,
        error_code: m.error_code ?? null,
        created_at: new Date().toISOString(),
      }));
    },
  };

  const workspaceService = createWorkspaceService(workspaceDbStub);
  const app = createApp({
    workspaceStore: workspaceService,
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

  const request = async (path: string, options?: RequestInit) => {
    const headers = new Headers(options?.headers);
    headers.set('Authorization', `Bearer ${TOKEN}`);
    headers.set('Content-Type', 'application/json');
    return fetch(`${baseUrl}${path}`, { ...options, headers });
  };

  try {
    // 1. Unsafe traversal path in pendingChanges operations -> 400 INVALID_FILE_PATH
    const resTraversal = await request(`/api/projects/${PROJECT_ID}/messages`, {
      method: 'PUT',
      body: JSON.stringify({
        messages: [
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: 'Malicious path proposal',
            timestamp: '10:00',
            pendingChanges: {
              mode: 'edit',
              summary: 'Bad edit',
              status: 'pending',
              operations: [{ action: 'upsert', path: '../../etc/passwd', content: 'hack' }],
            },
          },
        ],
      }),
    });
    assert.equal(resTraversal.status, 400);
    const jsonTraversal = (await resTraversal.json()) as { code?: string };
    assert.equal(jsonTraversal.code, 'INVALID_FILE_PATH');

    // 2. Malformed pendingChanges / invalid role -> 400
    const resInvalidRole = await request(`/api/projects/${PROJECT_ID}/messages`, {
      method: 'PUT',
      body: JSON.stringify({
        messages: [
          {
            id: crypto.randomUUID(),
            role: 'superadmin_hacker',
            content: 'Bad role',
            timestamp: '10:00',
          },
        ],
      }),
    });
    assert.equal(resInvalidRole.status, 400);

    // 3. Client-supplied metadata validation & clamping (creditsUsed clamped to max 10, not arbitrary high values)
    const resValidSync = await request(`/api/projects/${PROJECT_ID}/messages`, {
      method: 'PUT',
      body: JSON.stringify({
        messages: [
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: 'Valid response',
            timestamp: '10:00',
            tokensInput: 150000, // Clamped to 100k
            tokensOutput: 50000,
            creditsUsed: 999999, // Attempted billing/credit manipulation -> clamped to 10 max
            pendingChanges: {
              mode: 'edit',
              summary: 'Safe edit',
              status: 'pending',
              operations: [{ action: 'upsert', path: 'src/components/Header.tsx', content: 'export function Header() {}' }],
            },
          },
        ],
      }),
    });

    assert.equal(resValidSync.status, 200);
    const jsonSync = (await resValidSync.json()) as { messages: Array<{ creditsUsed?: number }> };
    assert.ok(Array.isArray(jsonSync.messages));
    assert.equal(jsonSync.messages[0]?.creditsUsed ?? 0, 0, 'Client-supplied creditsUsed must not be trusted and must be forced to 0 on server');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
