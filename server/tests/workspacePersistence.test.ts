import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import type { VerifiedTokenClaims } from '../middleware/authMiddleware.ts';
import {
  createWorkspaceService,
  type DbAiHistoryRow,
  type DbProjectFileRow,
  type DbProjectRow,
  type DbProjectSettingsRow,
  type DbProjectVersionRow,
  type DbUserProfileRow,
  type WorkspaceDbAdapter,
  type WorkspaceProjectDto,
} from '../services/workspaceService.ts';

function makeSyntheticJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.synthetic_sig`;
}

const futureExp = () => Math.floor(Date.now() / 1000) + 3600;

const USER_A: VerifiedTokenClaims = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'alice@projectforge.test',
  emailConfirmed: true,
  displayName: 'Alice Developer',
};

const USER_B: VerifiedTokenClaims = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'bob@projectforge.test',
  emailConfirmed: true,
  displayName: 'Bob Developer',
};

const TOKEN_A = makeSyntheticJwt({ sub: USER_A.userId, exp: futureExp() });
const TOKEN_B = makeSyntheticJwt({ sub: USER_B.userId, exp: futureExp() });

function createInMemoryWorkspaceDb(): WorkspaceDbAdapter & {
  activityLogs: Array<{ user_id: string; action: string; resource_type: string }>;
} {
  const profiles = new Map<string, DbUserProfileRow>();
  const projects = new Map<string, DbProjectRow>();
  const files = new Map<string, DbProjectFileRow>(); // key: `${project_id}:${path}`
  const versions = new Map<string, DbProjectVersionRow>();
  const settings = new Map<string, DbProjectSettingsRow>(); // key: `${user_id}:${project_id ?? 'global'}`
  const messages = new Map<string, DbAiHistoryRow[]>(); // key: `${project_id}:${user_id}`
  const activityLogs: Array<{ user_id: string; action: string; resource_type: string }> = [];

  let tick = 1;
  const nextIso = () => new Date(1765800000000 + tick++ * 1000).toISOString();

  return {
    activityLogs,

    async getProfile(userId) {
      return profiles.get(userId) ?? null;
    },

    async ensureProfile({ userId, email, displayName }) {
      const existing = profiles.get(userId);
      if (existing) return existing;
      const now = nextIso();
      const row: DbUserProfileRow = {
        id: userId,
        email: email.toLowerCase(),
        display_name: displayName || email.split('@')[0] || 'Developer',
        role_title: 'Full-Stack Engineer',
        organization: null,
        avatar_url: null,
        app_role: 'user',
        plan_tier: 'FREE',
        legacy_user_key: null,
        ui_preferences: {},
        created_at: now,
        updated_at: now,
      };
      profiles.set(userId, row);
      return row;
    },

    async updateProfile(userId, patch) {
      const existing = profiles.get(userId);
      if (!existing) throw new Error('Profile not found');
      const updated: DbUserProfileRow = {
        ...existing,
        ...patch,
        updated_at: nextIso(),
      };
      profiles.set(userId, updated);
      return updated;
    },

    async listProjectsByUser(userId) {
      return Array.from(projects.values())
        .filter((p) => p.user_id === userId)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },

    async getProjectById(projectId) {
      return projects.get(projectId) ?? null;
    },

    async createProject(input) {
      const now = nextIso();
      const row: DbProjectRow = {
        id: crypto.randomUUID(),
        ...input,
        created_at: now,
        updated_at: now,
      };
      projects.set(row.id, row);
      return row;
    },

    async updateProject(projectId, userId, patch) {
      const existing = projects.get(projectId);
      if (!existing || existing.user_id !== userId) {
        throw new Error('Project not found');
      }
      const updated: DbProjectRow = {
        ...existing,
        ...patch,
        updated_at: nextIso(),
      };
      projects.set(projectId, updated);
      return updated;
    },

    async deleteProject(projectId, userId) {
      const existing = projects.get(projectId);
      if (!existing || existing.user_id !== userId) return;
      projects.delete(projectId);
      for (const [key, f] of files.entries()) {
        if (f.project_id === projectId) files.delete(key);
      }
      for (const [vid, v] of versions.entries()) {
        if (v.project_id === projectId) versions.delete(vid);
      }
      settings.delete(`${userId}:${projectId}`);
      messages.delete(`${projectId}:${userId}`);
    },

    async listFilesByUser(userId) {
      return Array.from(files.values())
        .filter((f) => f.user_id === userId)
        .sort((a, b) => a.path.localeCompare(b.path));
    },

    async listFilesByProject(projectId, userId) {
      return Array.from(files.values())
        .filter((f) => f.project_id === projectId && f.user_id === userId)
        .sort((a, b) => a.path.localeCompare(b.path));
    },

    async upsertFiles(rows) {
      const result: DbProjectFileRow[] = [];
      for (const r of rows) {
        const key = `${r.project_id}:${r.path}`;
        const existing = files.get(key);
        const now = nextIso();
        const saved: DbProjectFileRow = {
          id: existing?.id ?? crypto.randomUUID(),
          project_id: r.project_id,
          user_id: r.user_id,
          path: r.path,
          name: r.name,
          folder: r.folder,
          language: r.language,
          content: r.content,
          sha256: r.sha256,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        files.set(key, saved);
        result.push(saved);
      }
      return result;
    },

    async renameFile({ projectId, userId, oldPath, newPath, newName, newFolder, newLanguage }) {
      const oldKey = `${projectId}:${oldPath}`;
      const existing = files.get(oldKey);
      if (!existing || existing.user_id !== userId) return null;
      files.delete(oldKey);
      const updated: DbProjectFileRow = {
        ...existing,
        path: newPath,
        name: newName,
        folder: newFolder,
        language: newLanguage,
        updated_at: nextIso(),
      };
      files.set(`${projectId}:${newPath}`, updated);
      return updated;
    },

    async deleteFile(projectId, userId, filePath) {
      const key = `${projectId}:${filePath}`;
      const existing = files.get(key);
      if (!existing || existing.user_id !== userId) return false;
      files.delete(key);
      return true;
    },

    async deleteFilesByPaths(projectId, userId, paths) {
      for (const p of paths) {
        const key = `${projectId}:${p}`;
        const existing = files.get(key);
        if (existing && existing.user_id === userId) {
          files.delete(key);
        }
      }
    },

    async listVersionsByUser(userId) {
      return Array.from(versions.values())
        .filter((v) => v.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async listVersionsByProject(projectId, userId) {
      return Array.from(versions.values())
        .filter((v) => v.project_id === projectId && v.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async getVersionById(projectId, versionId, userId) {
      const v = versions.get(versionId);
      if (!v || v.project_id !== projectId || v.user_id !== userId) return null;
      return v;
    },

    async createVersion(input) {
      const row: DbProjectVersionRow = {
        id: crypto.randomUUID(),
        project_id: input.project_id,
        user_id: input.user_id,
        label: input.label,
        summary: input.summary,
        modified_files: input.modified_files,
        files_snapshot: input.files_snapshot,
        created_at: nextIso(),
      };
      versions.set(row.id, row);
      return row;
    },

    async listSettingsByUser(userId) {
      return Array.from(settings.values()).filter((s) => s.user_id === userId);
    },

    async getSettingsForProject(projectId, userId) {
      return settings.get(`${userId}:${projectId ?? 'global'}`) ?? null;
    },

    async upsertSettings(input) {
      const key = `${input.user_id}:${input.project_id ?? 'global'}`;
      const existing = settings.get(key);
      const now = nextIso();
      const row: DbProjectSettingsRow = {
        id: existing?.id ?? crypto.randomUUID(),
        project_id: input.project_id,
        user_id: input.user_id,
        default_model_id: input.default_model_id,
        ai_temperature: input.ai_temperature,
        custom_system_prompt: input.custom_system_prompt,
        build_command: input.build_command,
        output_directory: input.output_directory,
        editor_preferences: input.editor_preferences,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      settings.set(key, row);
      return row;
    },

    async listMessagesByUser(userId) {
      const out: DbAiHistoryRow[] = [];
      for (const list of messages.values()) {
        for (const msg of list) {
          if (msg.user_id === userId) out.push(msg);
        }
      }
      return out.sort((a, b) => a.created_at.localeCompare(b.created_at));
    },

    async listMessagesByProject(projectId, userId) {
      return [...(messages.get(`${projectId}:${userId}`) ?? [])];
    },

    async replaceProjectMessages(projectId, userId, incoming) {
      const saved: DbAiHistoryRow[] = incoming.map((m) => ({
        id: crypto.randomUUID(),
        project_id: projectId,
        user_id: userId,
        role: m.role,
        content: m.content,
        provider_id: null,
        model_id: m.model_id,
        changed_files: m.changed_files,
        pending_changes: m.pending_changes,
        attachments: m.attachments,
        tokens_input: 0,
        tokens_output: 0,
        credits_used: 0,
        status: m.status,
        error_message: m.error_message,
        error_code: m.error_code,
        created_at: nextIso(),
      }));
      messages.set(`${projectId}:${userId}`, saved);
      return saved;
    },

    async logActivity(input) {
      activityLogs.push({
        user_id: input.user_id,
        action: input.action,
        resource_type: input.resource_type,
      });
    },
  };
}

async function startWorkspaceTestServer(useRealSupabaseAdapter = false) {
  const db = createInMemoryWorkspaceDb();
  const app = createApp({
    verifyToken: async (token) => {
      if (token === TOKEN_A) return { ...USER_A, exp: futureExp() };
      if (token === TOKEN_B) return { ...USER_B, exp: futureExp() };
      return null;
    },
    resolveUserRole: async () => 'user',
    workspaceStore: useRealSupabaseAdapter ? undefined : createWorkspaceService(db),
  });

  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test port.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    db,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function authHeaders(token: string, json = true): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Origin: 'http://localhost:3000',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

test('1. Workspace routes deny unauthenticated requests and fail closed when Supabase env vars are missing', async () => {
  const srv = await startWorkspaceTestServer(true);
  const prevUrl = process.env['SUPABASE_URL'];
  const prevService = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  delete process.env['SUPABASE_URL'];
  delete process.env['SUPABASE_SERVICE_ROLE_KEY'];

  try {
    const anonProfile = await fetch(`${srv.baseUrl}/api/profile`);
    assert.equal(anonProfile.status, 401);

    const anonProjects = await fetch(`${srv.baseUrl}/api/projects`);
    assert.equal(anonProjects.status, 401);

    const anonCreate = await fetch(`${srv.baseUrl}/api/projects`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked' }),
    });
    assert.equal(anonCreate.status, 401);

    // Authenticated request against real Supabase adapter fails closed with 503 SUPABASE_NOT_CONFIGURED
    const noConfigRes = await fetch(`${srv.baseUrl}/api/projects`, {
      headers: authHeaders(TOKEN_A, false),
    });
    assert.equal(noConfigRes.status, 503);
    const body = (await noConfigRes.json()) as { code?: string };
    assert.equal(body.code, 'SUPABASE_NOT_CONFIGURED');
  } finally {
    if (prevUrl !== undefined) process.env['SUPABASE_URL'] = prevUrl;
    if (prevService !== undefined) process.env['SUPABASE_SERVICE_ROLE_KEY'] = prevService;
    await srv.close();
  }
});

test('2. User profile & preferences persist and reject unsafe avatar URLs and privilege tampering', async () => {
  const srv = await startWorkspaceTestServer();
  try {
    const getRes = await fetch(`${srv.baseUrl}/api/profile`, {
      headers: authHeaders(TOKEN_A, false),
    });
    assert.equal(getRes.status, 200);
    const initial = (await getRes.json()) as {
      profile: { id: string; email: string; displayName: string; appRole: string; planTier: string };
      preferences: { defaultModelId: string; aiTemperature: number };
    };
    assert.equal(initial.profile.id, USER_A.userId);
    assert.equal(initial.profile.email, USER_A.email);
    assert.equal(initial.profile.appRole, 'user');

    // Attempt unsafe avatarUrl
    const badAvatar = await fetch(`${srv.baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({ avatarUrl: 'javascript:alert(1)' }),
    });
    assert.equal(badAvatar.status, 400);

    // Update profile + preferences while attempting to spoof privileged columns
    const patchRes = await fetch(`${srv.baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        displayName: 'Alice Principal',
        roleTitle: 'Staff Architect',
        organization: 'Northstar Labs',
        avatarUrl: 'https://example.com/avatar.png',
        appRole: 'super_admin',
        planTier: 'ENTERPRISE',
        email: 'spoofed@evil.com',
        uiPreferences: { themeMode: 'obsidian', accentColor: 'purple', editorFont: 'Fira Code' },
        preferences: {
          defaultModelId: 'gemini-4-hydrogen',
          aiTemperature: 0.7,
          customSystemPrompt: 'Strict TypeScript only.',
        },
      }),
    });
    assert.equal(patchRes.status, 200);
    const updated = (await patchRes.json()) as {
      profile: {
        email: string;
        displayName: string;
        roleTitle: string;
        organization: string;
        avatarUrl: string;
        appRole: string;
        planTier: string;
        uiPreferences: Record<string, unknown>;
      };
      preferences: { aiTemperature: number; customSystemPrompt: string };
    };
    assert.equal(updated.profile.displayName, 'Alice Principal');
    assert.equal(updated.profile.roleTitle, 'Staff Architect');
    assert.equal(updated.profile.organization, 'Northstar Labs');
    assert.equal(updated.profile.avatarUrl, 'https://example.com/avatar.png');
    assert.equal(updated.profile.appRole, 'user');
    assert.equal(updated.profile.planTier, 'FREE');
    assert.equal(updated.profile.email, USER_A.email);
    assert.equal(updated.profile.uiPreferences.themeMode, 'obsidian');
    assert.equal(updated.preferences.aiTemperature, 0.7);
    assert.equal(updated.preferences.customSystemPrompt, 'Strict TypeScript only.');
  } finally {
    await srv.close();
  }
});

test('3. Project CRUD, file & folder persistence, path validation, and version restore work end-to-end', async () => {
  const srv = await startWorkspaceTestServer();
  try {
    // Reject invalid UUID
    const invalidIdRes = await fetch(`${srv.baseUrl}/api/projects/not-a-uuid`, {
      headers: authHeaders(TOKEN_A, false),
    });
    assert.equal(invalidIdRes.status, 400);

    // Create project
    const createRes = await fetch(`${srv.baseUrl}/api/projects`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        name: 'Telemetry Forge',
        description: 'Realtime GPU cluster analytics',
        framework: 'React + Vite',
        initialPrompt: 'Scaffold telemetry dashboard',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdPayload = (await createRes.json()) as { project: WorkspaceProjectDto };
    const project = createdPayload.project;
    assert.match(project.id, /^[0-9a-f-]{36}$/i);
    assert.ok(project.files.some((f) => f.path === 'src/App.tsx'));
    assert.equal(project.versions.length, 1);
    assert.ok(project.messages.some((m) => m.role === 'user' && m.content.includes('Scaffold telemetry')));

    const baselineVersionId = project.versions[0].id;

    // Unsafe paths must fail with 400
    for (const unsafePath of ['../secret.ts', '/etc/passwd', 'src\\bad.ts', '.env', '.env.production']) {
      const badFileRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/files`, {
        method: 'POST',
        headers: authHeaders(TOKEN_A),
        body: JSON.stringify({ path: unsafePath, content: 'SECRET=123' }),
      });
      assert.equal(badFileRes.status, 400, `Expected 400 for unsafe path "${unsafePath}"`);
    }

    // Create folder + upsert file + rename file + rename folder
    const folderRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/folders`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({ folderPath: 'src/features/metrics' }),
    });
    assert.equal(folderRes.status, 200);

    const fileRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/files`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        path: 'src/features/metrics/Card.tsx',
        content: 'export const Card = () => <div>v1</div>;',
      }),
    });
    assert.equal(fileRes.status, 200);

    const renameFileRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/files/rename`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        oldPath: 'src/features/metrics/Card.tsx',
        newPath: 'src/features/metrics/MetricCard.tsx',
      }),
    });
    assert.equal(renameFileRes.status, 200);

    const renameFolderRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/folders/rename`, {
      method: 'PATCH',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        oldFolderPath: 'src/features/metrics',
        newFolderPath: 'src/features/telemetry',
      }),
    });
    assert.equal(renameFolderRes.status, 200);
    const renamedProj = (await renameFolderRes.json()) as { project: WorkspaceProjectDto };
    assert.ok(renamedProj.project.folders.includes('src/features/telemetry'));
    assert.ok(
      renamedProj.project.files.some((f) => f.path === 'src/features/telemetry/MetricCard.tsx')
    );

    // Batch save + version snapshot
    const batchRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/files/batch`, {
      method: 'PUT',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        files: [
          {
            path: 'src/features/telemetry/MetricCard.tsx',
            content: 'export const MetricCard = () => <div>v2</div>;',
          },
        ],
        createVersionSnapshot: true,
        snapshotLabel: 'v1.1 Telemetry Update',
        snapshotSummary: 'Updated MetricCard',
      }),
    });
    assert.equal(batchRes.status, 200);
    const batchBody = (await batchRes.json()) as {
      project: WorkspaceProjectDto;
      version: { id: string; label: string } | null;
    };
    assert.equal(batchBody.version?.label, 'v1.1 Telemetry Update');
    assert.equal(batchBody.project.versions.length, 2);

    // Restore baseline version: MetricCard.tsx (added after baseline) must be removed
    const restoreRes = await fetch(
      `${srv.baseUrl}/api/projects/${project.id}/versions/${baselineVersionId}/restore`,
      {
        method: 'POST',
        headers: authHeaders(TOKEN_A),
        body: JSON.stringify({}),
      }
    );
    assert.equal(restoreRes.status, 200);
    const restoredBody = (await restoreRes.json()) as { project: WorkspaceProjectDto };
    assert.equal(
      restoredBody.project.files.some((f) => f.path === 'src/features/telemetry/MetricCard.tsx'),
      false
    );
    assert.equal(restoredBody.project.versions.length, 3);
    assert.ok(restoredBody.project.versions[0].summary.includes('Restored from'));

    // Project settings + AI messages persistence
    const settingsRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/settings`, {
      method: 'PUT',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        defaultModelId: 'gemini-4-hydrogen',
        aiTemperature: 0.2,
        buildCommand: 'npm run build:prod',
        outputDirectory: 'build',
        editorPreferences: { editorFont: 'Fira Code', tabSize: 4, wordWrap: false },
      }),
    });
    assert.equal(settingsRes.status, 200);

    const msgsRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}/messages`, {
      method: 'PUT',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        messages: [
          { role: 'user', content: 'Add dark chart legend' },
          { role: 'assistant', content: 'Updated chart legend', changedFiles: ['src/App.tsx'] },
        ],
      }),
    });
    assert.equal(msgsRes.status, 200);

    // Rename project via PATCH & verify full GET hydration
    const patchProjRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({ name: 'Telemetry Forge Pro', framework: 'Next.js App' }),
    });
    assert.equal(patchProjRes.status, 200);

    const getProjRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}`, {
      headers: authHeaders(TOKEN_A, false),
    });
    assert.equal(getProjRes.status, 200);
    const fetched = ((await getProjRes.json()) as { project: WorkspaceProjectDto }).project;
    assert.equal(fetched.name, 'Telemetry Forge Pro');
    assert.equal(fetched.framework, 'Next.js App');
    assert.equal(fetched.settings?.buildCommand, 'npm run build:prod');
    assert.equal(fetched.settings?.outputDirectory, 'build');
    assert.equal(fetched.messages.length, 2);

    // Delete project and confirm 404
    const delRes = await fetch(`${srv.baseUrl}/api/projects/${project.id}`, {
      method: 'DELETE',
      headers: authHeaders(TOKEN_A, false),
    });
    assert.equal(delRes.status, 200);

    const afterDelete = await fetch(`${srv.baseUrl}/api/projects/${project.id}`, {
      headers: authHeaders(TOKEN_A, false),
    });
    assert.equal(afterDelete.status, 404);
  } finally {
    await srv.close();
  }
});

test('4. Cross-user project, file, folder, version, settings, and message access is strictly forbidden (403)', async () => {
  const srv = await startWorkspaceTestServer();
  try {
    const createRes = await fetch(`${srv.baseUrl}/api/projects`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify({
        name: 'Alice Private App',
        description: 'Confidential workspace',
        framework: 'React + Vite',
      }),
    });
    assert.equal(createRes.status, 201);
    const project = ((await createRes.json()) as { project: WorkspaceProjectDto }).project;
    const versionId = project.versions[0].id;

    // Bob's project list is completely isolated
    const bobList = await fetch(`${srv.baseUrl}/api/projects`, {
      headers: authHeaders(TOKEN_B, false),
    });
    assert.equal(bobList.status, 200);
    const bobProjects = ((await bobList.json()) as { projects: WorkspaceProjectDto[] }).projects;
    assert.equal(bobProjects.length, 0);

    const forbiddenChecks: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [
      { method: 'GET', path: `/api/projects/${project.id}` },
      { method: 'PATCH', path: `/api/projects/${project.id}`, body: { name: 'Hijacked' } },
      { method: 'DELETE', path: `/api/projects/${project.id}` },
      {
        method: 'POST',
        path: `/api/projects/${project.id}/files`,
        body: { path: 'src/hack.ts', content: 'hacked' },
      },
      {
        method: 'PUT',
        path: `/api/projects/${project.id}/files/batch`,
        body: { files: [{ path: 'src/hack.ts', content: 'hacked' }] },
      },
      {
        method: 'POST',
        path: `/api/projects/${project.id}/files/rename`,
        body: { oldPath: 'src/App.tsx', newPath: 'src/Evil.tsx' },
      },
      {
        method: 'DELETE',
        path: `/api/projects/${project.id}/files?path=${encodeURIComponent('src/App.tsx')}`,
      },
      {
        method: 'POST',
        path: `/api/projects/${project.id}/folders`,
        body: { folderPath: 'src/stolen' },
      },
      {
        method: 'PATCH',
        path: `/api/projects/${project.id}/folders/rename`,
        body: { oldFolderPath: 'src', newFolderPath: 'stolen' },
      },
      {
        method: 'DELETE',
        path: `/api/projects/${project.id}/folders`,
        body: { folderPath: 'src', deleteFiles: true },
      },
      { method: 'GET', path: `/api/projects/${project.id}/versions` },
      { method: 'POST', path: `/api/projects/${project.id}/versions`, body: { label: 'Injected' } },
      { method: 'POST', path: `/api/projects/${project.id}/versions/${versionId}/restore`, body: {} },
      { method: 'GET', path: `/api/projects/${project.id}/settings` },
      {
        method: 'PUT',
        path: `/api/projects/${project.id}/settings`,
        body: { customSystemPrompt: 'evil' },
      },
      {
        method: 'PUT',
        path: `/api/projects/${project.id}/messages`,
        body: { messages: [{ role: 'user', content: 'hijack' }] },
      },
    ];

    for (const check of forbiddenChecks) {
      const res = await fetch(`${srv.baseUrl}${check.path}`, {
        method: check.method,
        headers: authHeaders(TOKEN_B, check.body !== undefined),
        body: check.body !== undefined ? JSON.stringify(check.body) : undefined,
      });
      assert.equal(
        res.status,
        403,
        `Expected 403 PROJECT_FORBIDDEN for Bob calling ${check.method} ${check.path}, got ${res.status}`
      );
    }
  } finally {
    await srv.close();
  }
});

test('5. Local browser project migration preserves files/versions/messages and prevents duplicate imports', async () => {
  const srv = await startWorkspaceTestServer();
  try {
    const localPayload = {
      projects: [
        {
          localId: 'proj_local_demo_1',
          name: 'Local Billing Starter',
          description: 'Migrated from local browser workspace',
          framework: 'React + Vite',
          folders: ['src', 'src/components'],
          files: [
            { path: 'src/App.tsx', content: 'export default function App() { return <div>Migrated</div>; }' },
            { path: 'src/components/Banner.tsx', content: 'export const Banner = () => <p>Hi</p>;' },
          ],
          versions: [
            {
              label: 'v1.0 Local Checkpoint',
              summary: 'Saved before login',
              modifiedFiles: ['src/App.tsx'],
              filesSnapshot: [
                { path: 'src/App.tsx', content: 'export default function App() { return <div>Old</div>; }' },
              ],
            },
          ],
          messages: [
            { role: 'user', content: 'Build local prototype' },
            { role: 'assistant', content: 'Created App and Banner' },
          ],
        },
      ],
    };

    const firstImport = await fetch(`${srv.baseUrl}/api/projects/import-local`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify(localPayload),
    });
    assert.equal(firstImport.status, 200);
    const firstBody = (await firstImport.json()) as {
      importedProjects: WorkspaceProjectDto[];
      skippedLocalIds: string[];
      importedLocalProjects: Record<string, { projectId: string }>;
    };
    assert.equal(firstBody.importedProjects.length, 1);
    assert.equal(firstBody.skippedLocalIds.length, 0);
    const migrated = firstBody.importedProjects[0];
    assert.equal(migrated.name, 'Local Billing Starter');
    assert.ok(migrated.files.some((f) => f.path === 'src/components/Banner.tsx'));
    assert.ok(migrated.versions.some((v) => v.label === 'v1.0 Local Checkpoint'));
    assert.equal(migrated.messages.length, 2);
    assert.ok(firstBody.importedLocalProjects['proj_local_demo_1']?.projectId === migrated.id);

    // Re-importing the exact same localId must skip without creating duplicates
    const secondImport = await fetch(`${srv.baseUrl}/api/projects/import-local`, {
      method: 'POST',
      headers: authHeaders(TOKEN_A),
      body: JSON.stringify(localPayload),
    });
    assert.equal(secondImport.status, 200);
    const secondBody = (await secondImport.json()) as {
      importedProjects: WorkspaceProjectDto[];
      skippedLocalIds: string[];
    };
    assert.equal(secondBody.importedProjects.length, 0);
    assert.deepEqual(secondBody.skippedLocalIds, ['proj_local_demo_1']);

    const listAfter = await fetch(`${srv.baseUrl}/api/projects`, {
      headers: authHeaders(TOKEN_A, false),
    });
    const listed = ((await listAfter.json()) as { projects: WorkspaceProjectDto[] }).projects;
    assert.equal(listed.length, 1);
  } finally {
    await srv.close();
  }
});
