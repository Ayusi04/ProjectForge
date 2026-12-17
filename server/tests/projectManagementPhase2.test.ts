import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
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
  userId: 'aaaa1111-1111-4111-8111-111111111111',
  email: 'phase2-alice@projectforge.test',
  emailConfirmed: true,
  displayName: 'Alice Phase2',
};

const USER_B: VerifiedTokenClaims = {
  userId: 'bbbb2222-2222-4222-8222-222222222222',
  email: 'phase2-bob@projectforge.test',
  emailConfirmed: true,
  displayName: 'Bob Phase2',
};

const TOKEN_A = makeSyntheticJwt({ sub: USER_A.userId, exp: futureExp() });
const TOKEN_B = makeSyntheticJwt({ sub: USER_B.userId, exp: futureExp() });

function createInMemoryDb(options?: { failOnCreateVersion?: boolean }) {
  const profiles = new Map<string, DbUserProfileRow>();
  const projects = new Map<string, DbProjectRow>();
  const files = new Map<string, DbProjectFileRow>();
  const versions = new Map<string, DbProjectVersionRow>();
  const settings = new Map<string, DbProjectSettingsRow>();
  const messages = new Map<string, DbAiHistoryRow[]>();

  let tick = 1;
  const nextIso = () => new Date(1766000000000 + tick++ * 1000).toISOString();

  const adapter: WorkspaceDbAdapter & {
    _projects: Map<string, DbProjectRow>;
    _files: Map<string, DbProjectFileRow>;
  } = {
    _projects: projects,
    _files: files,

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
        plan_tier: 'PRO',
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
      const updated: DbUserProfileRow = { ...existing, ...patch, updated_at: nextIso() };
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
      if (!existing || existing.user_id !== userId) throw new Error('Project not found');
      const updated: DbProjectRow = { ...existing, ...patch, updated_at: nextIso() };
      projects.set(projectId, updated);
      return updated;
    },

    async deleteProject(projectId, userId) {
      const existing = projects.get(projectId);
      if (!existing || existing.user_id !== userId) return;
      projects.delete(projectId);
      for (const [key, row] of files.entries()) {
        if (row.project_id === projectId) files.delete(key);
      }
      for (const [id, row] of versions.entries()) {
        if (row.project_id === projectId) versions.delete(id);
      }
      settings.delete(`${userId}:${projectId}`);
      messages.delete(`${projectId}:${userId}`);
    },

    async listFilesByUser(userId) {
      return Array.from(files.values()).filter((f) => f.user_id === userId);
    },

    async listFileSummariesByUser(userId) {
      return Array.from(files.values())
        .filter((f) => f.user_id === userId)
        .map((f) => ({ project_id: f.project_id, path: f.path }));
    },

    async listVersionSummariesByUser(userId) {
      return Array.from(versions.values())
        .filter((v) => v.user_id === userId)
        .map((v) => ({ project_id: v.project_id }));
    },

    async listMessageSummariesByUser(userId) {
      const out: Array<{ project_id: string; role: 'user' | 'assistant' }> = [];
      for (const list of messages.values()) {
        for (const m of list) {
          if (m.user_id === userId) {
            out.push({ project_id: m.project_id, role: m.role });
          }
        }
      }
      return out;
    },

    async listFilesByProject(projectId, userId) {
      return Array.from(files.values())
        .filter((f) => f.project_id === projectId && f.user_id === userId)
        .sort((a, b) => a.path.localeCompare(b.path));
    },

    async upsertFiles(rows) {
      const out: DbProjectFileRow[] = [];
      for (const r of rows) {
        const key = `${r.project_id}:${r.path}`;
        const existing = files.get(key);
        const now = nextIso();
        const saved: DbProjectFileRow = {
          id: existing?.id ?? crypto.randomUUID(),
          ...r,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        files.set(key, saved);
        out.push(saved);
      }
      return out;
    },

    async renameFile({ projectId, userId, oldPath, newPath, newName, newFolder, newLanguage }) {
      const existing = files.get(`${projectId}:${oldPath}`);
      if (!existing || existing.user_id !== userId) return null;
      files.delete(`${projectId}:${oldPath}`);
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
        const existing = files.get(`${projectId}:${p}`);
        if (existing && existing.user_id === userId) {
          files.delete(`${projectId}:${p}`);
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
      const found = versions.get(versionId);
      if (!found || found.project_id !== projectId || found.user_id !== userId) return null;
      return found;
    },

    async createVersion(input) {
      if (options?.failOnCreateVersion) {
        throw new Error('Simulated version snapshot database failure');
      }
      const row: DbProjectVersionRow = {
        id: crypto.randomUUID(),
        ...input,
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
        ...input,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      settings.set(key, row);
      return row;
    },

    async listMessagesByUser(userId) {
      const out: DbAiHistoryRow[] = [];
      for (const list of messages.values()) {
        for (const m of list) {
          if (m.user_id === userId) out.push(m);
        }
      }
      return out;
    },

    async listMessagesByProject(projectId, userId) {
      return messages.get(`${projectId}:${userId}`) ?? [];
    },

    async replaceProjectMessages(projectId, userId, items) {
      const rows: DbAiHistoryRow[] = items.map((m) => ({
        id: crypto.randomUUID(),
        project_id: projectId,
        user_id: userId,
        role: m.role,
        content: m.content,
        provider_id: null,
        model_id: m.model_id ?? null,
        changed_files: m.changed_files ?? [],
        pending_changes: m.pending_changes ?? null,
        attachments: m.attachments ?? [],
        tokens_input: 0,
        tokens_output: 0,
        credits_used: 0,
        status: m.status,
        error_message: m.error_message ?? null,
        error_code: m.error_code ?? null,
        created_at: nextIso(),
      }));
      messages.set(`${projectId}:${userId}`, rows);
      return rows;
    },

    async logActivity() {
      // no-op in test
    },
  };

  return adapter;
}

async function startTestServer(dbOptions?: { failOnCreateVersion?: boolean }) {
  const db = createInMemoryDb(dbOptions);
  const workspaceStore = createWorkspaceService(db);
  const app = createApp({
    workspaceStore,
    verifyToken: async (token) => {
      if (token === TOKEN_A) return { ...USER_A, exp: futureExp() };
      if (token === TOKEN_B) return { ...USER_B, exp: futureExp() };
      return null;
    },
    resolveUserRole: async () => 'user',
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function api<T = Record<string, unknown>>(
    method: string,
    routePath: string,
    token?: string,
    body?: unknown
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {
      Origin: 'http://localhost:3000',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, data };
  }

  return {
    db,
    api,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Phase 2 lifecycle: create, lightweight dashboard refresh, open & refresh inside project, rename + preview_url sync, duplicate, file save + version restore, delete, and cross-user isolation', async () => {
  const { api, close } = await startTestServer();
  try {
    // 1. Create project
    const createRes = await api<{ project: WorkspaceProjectDto }>(
      'POST',
      '/api/projects',
      TOKEN_A,
      {
        name: 'Apollo Workspace',
        description: 'Phase 2 lifecycle test workspace',
        framework: 'React + Vite',
        initialPrompt: 'Build a real-time analytics shell',
      }
    );
    assert.equal(createRes.status, 201);
    const created = createRes.data.project;
    assert.equal(created.name, 'Apollo Workspace');
    assert.equal(created.slug, 'apollo-workspace');
    assert.equal(created.previewUrl, 'https://apollo-workspace.preview.projectforge.dev');
    assert.equal(created.hydrated, true);
    assert.ok(created.files.length >= 2);
    assert.equal(created.versions.length, 1);
    const initialVersionId = created.versions[0].id;

    // 2. Refresh dashboard via lightweight summary listing (?summary=1)
    const summaryRes = await api<{ projects: WorkspaceProjectDto[] }>(
      'GET',
      '/api/projects?summary=1',
      TOKEN_A
    );
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.data.projects.length, 1);
    const summaryProj = summaryRes.data.projects[0];
    assert.equal(summaryProj.id, created.id);
    assert.equal(summaryProj.hydrated, false);
    assert.equal(summaryProj.files.length, 0);
    assert.equal(summaryProj.versions.length, 0);
    assert.equal(summaryProj.messages.length, 0);
    assert.equal(summaryProj.fileCount, created.files.length);
    assert.equal(summaryProj.versionCount, 1);
    assert.equal(summaryProj.promptCount, 1);

    // 3. Open existing project / refresh while inside project via GET /api/projects/:projectId
    const openRes = await api<{ project: WorkspaceProjectDto }>(
      'GET',
      `/api/projects/${created.id}`,
      TOKEN_A
    );
    assert.equal(openRes.status, 200);
    assert.equal(openRes.data.project.hydrated, true);
    assert.equal(openRes.data.project.files.length, created.files.length);
    assert.equal(openRes.data.project.versions.length, 1);

    // 4. Rename project -> slug AND managed previewUrl stay synchronized
    const renameRes = await api<{ project: WorkspaceProjectDto }>(
      'PATCH',
      `/api/projects/${created.id}`,
      TOKEN_A,
      { name: 'Apollo Cloud Studio' }
    );
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.data.project.name, 'Apollo Cloud Studio');
    assert.equal(renameRes.data.project.slug, 'apollo-cloud-studio');
    assert.equal(
      renameRes.data.project.previewUrl,
      'https://apollo-cloud-studio.preview.projectforge.dev'
    );

    // Custom preview URL is preserved across rename when not explicitly overwritten
    const customUrlRes = await api<{ project: WorkspaceProjectDto }>(
      'PATCH',
      `/api/projects/${created.id}`,
      TOKEN_A,
      { previewUrl: 'https://custom.apollo.example.com' }
    );
    assert.equal(customUrlRes.status, 200);
    const renameAgainRes = await api<{ project: WorkspaceProjectDto }>(
      'PATCH',
      `/api/projects/${created.id}`,
      TOKEN_A,
      { name: 'Apollo Enterprise' }
    );
    assert.equal(renameAgainRes.status, 200);
    assert.equal(renameAgainRes.data.project.slug, 'apollo-enterprise');
    assert.equal(renameAgainRes.data.project.previewUrl, 'https://custom.apollo.example.com');

    // 5. Create and save files + create snapshot + restore baseline version
    const fileCreateRes = await api<{ file: { path: string; content: string } }>(
      'POST',
      `/api/projects/${created.id}/files`,
      TOKEN_A,
      {
        path: 'src/metrics.ts',
        content: 'export const VERSION = 2;\n',
        language: 'typescript',
      }
    );
    assert.equal(fileCreateRes.status, 200);
    assert.equal(fileCreateRes.data.file.path, 'src/metrics.ts');

    const batchRes = await api<{ project: WorkspaceProjectDto }>(
      'PUT',
      `/api/projects/${created.id}/files/batch`,
      TOKEN_A,
      {
        files: [
          { path: 'src/metrics.ts', content: 'export const VERSION = 3;\n', language: 'typescript' },
        ],
        createVersionSnapshot: true,
        snapshotLabel: 'v1.1 Metrics Added',
        snapshotSummary: 'Added metrics module',
      }
    );
    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.data.project.versions.length, 2);
    assert.ok(batchRes.data.project.files.some((f) => f.path === 'src/metrics.ts'));

    // Restore v1.0 baseline snapshot
    const restoreRes = await api<{ project: WorkspaceProjectDto }>(
      'POST',
      `/api/projects/${created.id}/versions/${initialVersionId}/restore`,
      TOKEN_A,
      {}
    );
    assert.equal(restoreRes.status, 200);
    assert.equal(
      restoreRes.data.project.files.some((f) => f.path === 'src/metrics.ts'),
      false,
      'Restoring baseline version removes file added later'
    );

    // 6. Duplicate project using freshly hydrated source files
    const fullForDup = await api<{ project: WorkspaceProjectDto }>(
      'GET',
      `/api/projects/${created.id}`,
      TOKEN_A
    );
    const dupRes = await api<{ project: WorkspaceProjectDto }>(
      'POST',
      '/api/projects',
      TOKEN_A,
      {
        name: `${fullForDup.data.project.name} Copy`,
        description: fullForDup.data.project.description,
        framework: fullForDup.data.project.framework,
        folders: fullForDup.data.project.folders,
        files: fullForDup.data.project.files.map((f) => ({
          path: f.path,
          content: f.content,
          language: f.language,
        })),
      }
    );
    assert.equal(dupRes.status, 201);
    assert.notEqual(dupRes.data.project.id, created.id);
    assert.equal(dupRes.data.project.files.length, fullForDup.data.project.files.length);

    // 7. Cross-user isolation: User B cannot read, update, save files, restore versions, or delete User A's project
    const forbiddenGet = await api('GET', `/api/projects/${created.id}`, TOKEN_B);
    assert.equal(forbiddenGet.status, 403);
    assert.equal(forbiddenGet.data.code, 'PROJECT_FORBIDDEN');

    const forbiddenPatch = await api('PATCH', `/api/projects/${created.id}`, TOKEN_B, {
      name: 'Hijacked',
    });
    assert.equal(forbiddenPatch.status, 403);

    const forbiddenFile = await api('POST', `/api/projects/${created.id}/files`, TOKEN_B, {
      path: 'src/evil.ts',
      content: 'x',
    });
    assert.equal(forbiddenFile.status, 403);

    const forbiddenRestore = await api(
      'POST',
      `/api/projects/${created.id}/versions/${initialVersionId}/restore`,
      TOKEN_B,
      {}
    );
    assert.equal(forbiddenRestore.status, 403);

    const forbiddenDelete = await api('DELETE', `/api/projects/${created.id}`, TOKEN_B);
    assert.equal(forbiddenDelete.status, 403);

    const bobList = await api<{ projects: WorkspaceProjectDto[] }>(
      'GET',
      '/api/projects?summary=1',
      TOKEN_B
    );
    assert.equal(bobList.status, 200);
    assert.equal(bobList.data.projects.length, 0);

    // 8. Delete project and verify 404 on subsequent open
    const delRes = await api<{ ok: boolean; deletedId: string }>(
      'DELETE',
      `/api/projects/${created.id}`,
      TOKEN_A
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.ok, true);
    assert.equal(delRes.data.deletedId, created.id);

    const afterDeleteGet = await api('GET', `/api/projects/${created.id}`, TOKEN_A);
    assert.equal(afterDeleteGet.status, 404);
    assert.equal(afterDeleteGet.data.code, 'PROJECT_NOT_FOUND');

    const afterDeleteList = await api<{ projects: WorkspaceProjectDto[] }>(
      'GET',
      '/api/projects?summary=1',
      TOKEN_A
    );
    assert.equal(afterDeleteList.status, 200);
    assert.equal(afterDeleteList.data.projects.length, 1);
    assert.equal(afterDeleteList.data.projects[0].id, dupRes.data.project.id);
  } finally {
    await close();
  }
});

test('Phase 2 regression: failed project initialization rolls back orphaned project and child files', async () => {
  const { db, api, close } = await startTestServer({ failOnCreateVersion: true });
  try {
    const res = await api('POST', '/api/projects', TOKEN_A, {
      name: 'Rollback Test Project',
      description: 'Should not leave orphan row if version creation fails',
      framework: 'React + Vite',
    });
    assert.equal(res.status, 500);
    assert.equal(db._projects.size, 0, 'Orphaned project row must be cleaned up on setup failure');
    assert.equal(db._files.size, 0, 'Orphaned project files must be cleaned up on setup failure');
  } finally {
    await close();
  }
});

test('Phase 2 static regression guards: no service-role key in frontend, no mock builder fallback, no fabricated dashboard prompt offset', () => {
  const root = process.cwd();
  const srcDir = path.join(root, 'src');

  const walkFiles = (dir: string): string[] => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const result: string[] = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        result.push(...walkFiles(full));
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        result.push(full);
      }
    }
    return result;
  };

  const forbiddenServiceKeyPattern =
    /(import\.meta\.env|process\.env)\s*\.\s*(VITE_)?SUPABASE_SERVICE_ROLE_KEY|VITE_SUPABASE_SERVICE_ROLE_KEY/;
  for (const filePath of walkFiles(srcDir)) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(
      forbiddenServiceKeyPattern.test(content),
      false,
      `Frontend file ${filePath} must never access or bundle SUPABASE_SERVICE_ROLE_KEY`
    );
  }

  const navSource = fs.readFileSync(path.join(srcDir, 'hooks/useNavigation.ts'), 'utf8');
  assert.equal(
    navSource.includes('proj_ledgerflow'),
    false,
    'useNavigation.ts must not fall back to mock project ID proj_ledgerflow'
  );

  const dashboardSource = fs.readFileSync(
    path.join(srcDir, 'pages/DashboardOverviewPage.tsx'),
    'utf8'
  );
  assert.equal(
    dashboardSource.includes('totalPrompts + 12'),
    false,
    'DashboardOverviewPage.tsx must not fabricate + 12 AI prompts'
  );
  assert.equal(
    dashboardSource.includes('setTimeout(r, 280)'),
    false,
    'DashboardOverviewPage.tsx must not inject artificial creation delays'
  );

  const appSource = fs.readFileSync(path.join(srcDir, 'App.tsx'), 'utf8');
  assert.ok(appSource.includes('store.openProject('), 'App.tsx must hydrate opened projects via openProject');
  assert.ok(
    appSource.includes('fetchProjectByIdApi'),
    'App.tsx must hydrate full source files before duplicating summary projects'
  );
});
