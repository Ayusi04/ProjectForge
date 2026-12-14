import 'dotenv/config';
import express from 'express';
import path from 'path';
import {
  DEFAULT_AI_MODEL_ID,
  getProviderCatalogWithStatus,
  streamAICodingResponse,
  type ChatHistoryTurn,
  type ProjectFileContext,
} from './server/aiProviders.ts';
import {
  getCloudProvidersStatus,
  getWorkspaceSnapshot,
  runCloudCommandStream,
  startCloudDevServer,
  startCloudWorkspace,
  stopCloudWorkspace,
  syncCloudWorkspaceFiles,
  type CloudFileInput,
  type CloudProviderId,
} from './server/cloudProviders.ts';
import { bundleProjectPreview, type PreviewInputFile } from './server/previewBundler.ts';
import { getRegisteredDatabaseProviders } from './server/providers/databaseProvider.ts';
import { supabaseProviderAdapter } from './server/providers/supabaseProvider.ts';
import {
  createSupabaseUser,
  deleteSupabaseUser,
  listSupabaseUsers,
  updateSupabaseUserPassword,
} from './server/services/authService.ts';
import {
  buildCreateTableDdl,
  executeLiveAddColumn,
  executeLiveCreateTable,
  executeLiveDeleteRow,
  executeLiveDropTable,
  executeLiveInsertRow,
  executeLiveRenameTable,
  executeLiveUpdateRow,
  getApiUsageMetrics,
  listLiveSchemaTables,
  recordApiUsage,
  type ColumnDefinitionInput,
} from './server/services/databaseService.ts';
import { applyLiveMigration, generateAiDatabaseSchema } from './server/services/migrationService.ts';
import { analyzeSqlSafety, executeLiveSql, formatSqlQuery } from './server/services/sqlService.ts';
import {
  createStorageBucket,
  deleteBucketObject,
  listBucketObjects,
  listStorageBuckets,
  uploadBucketObject,
} from './server/services/storageService.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use('/api/database/storage/upload', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '2mb' }));

  app.use('/api/database', (req, res, next) => {
    const start = Date.now();
    const routePath = (req.originalUrl || `/api/database${req.path}`).split('?')[0];
    res.on('finish', () => {
      if (routePath === '/api/database/api-usage') return;
      recordApiUsage(routePath, req.method, Date.now() - start, res.statusCode >= 400);
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/ai/providers', (_req, res) => {
    res.json({
      defaultProvider: 'gemini',
      defaultModelId: DEFAULT_AI_MODEL_ID,
      providers: getProviderCatalogWithStatus(),
    });
  });

  app.post('/api/ai/chat', async (req, res) => {
    const body = req.body as {
      modelId?: string;
      prompt?: string;
      mode?: 'scaffold' | 'edit';
      projectName?: string;
      framework?: string;
      files?: ProjectFileContext[];
      history?: ChatHistoryTurn[];
    };

    if (!body?.prompt?.trim() || !body?.modelId) {
      res.status(400).json({ error: 'Both modelId and prompt are required.' });
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await streamAICodingResponse({
        modelId: body.modelId,
        prompt: body.prompt.trim(),
        mode: body.mode === 'edit' ? 'edit' : 'scaffold',
        projectName: body.projectName || 'Workspace Project',
        framework: body.framework || 'React + Vite',
        files: Array.isArray(body.files) ? body.files : [],
        history: Array.isArray(body.history) ? body.history : [],
        signal: abortController.signal,
        onTextChunk: (delta) => {
          sendEvent('chunk', { delta });
        },
      });
      sendEvent('done', { ok: true });
      res.end();
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number; provider?: string; envVar?: string };
      if (!abortController.signal.aborted) {
        sendEvent('error', {
          message: errObj.message || 'AI generation failed.',
          code: errObj.code || 'PROVIDER_ERROR',
          provider: errObj.provider,
          envVar: errObj.envVar,
        });
      }
      res.end();
    }
  });

  app.post('/api/preview/bundle', async (req, res) => {
    const body = req.body as { files?: PreviewInputFile[] };
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ ok: false, error: 'Missing workspace files array.' });
      return;
    }
    const result = await bundleProjectPreview(body.files);
    res.status(result.ok ? 200 : 422).json(result);
  });

  // --- Cloud Execution Engine Routes ---

  app.get('/api/cloud/providers', (_req, res) => {
    const providers = getCloudProvidersStatus();
    res.json({
      configured: providers.some((p) => p.configured),
      providers,
    });
  });

  app.get('/api/cloud/workspaces/:projectId', (req, res) => {
    const snapshot = getWorkspaceSnapshot(req.params.projectId);
    res.json({ workspace: snapshot });
  });

  app.post('/api/cloud/workspaces/start', async (req, res) => {
    const body = req.body as {
      projectId?: string;
      projectName?: string;
      framework?: string;
      providerId?: CloudProviderId;
      files?: CloudFileInput[];
    };

    if (!body?.projectId || !Array.isArray(body.files)) {
      res.status(400).json({ error: 'projectId and files are required.' });
      return;
    }

    try {
      const workspace = await startCloudWorkspace({
        projectId: body.projectId,
        projectName: body.projectName || 'Workspace',
        framework: body.framework || 'React + Vite',
        providerId: body.providerId === 'daytona' ? 'daytona' : 'e2b',
        files: body.files,
      });
      res.json({ workspace });
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number; provider?: string; envVar?: string };
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code || 'CLOUD_START_ERROR',
        provider: errObj.provider,
        envVar: errObj.envVar,
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/stop', async (req, res) => {
    try {
      const workspace = await stopCloudWorkspace(req.params.projectId);
      res.json({ workspace });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to stop cloud workspace.',
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/sync', async (req, res) => {
    const body = req.body as { files?: CloudFileInput[] };
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ error: 'files array is required.' });
      return;
    }
    try {
      const result = await syncCloudWorkspaceFiles(req.params.projectId, body.files);
      res.json(result);
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number };
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code,
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/exec', async (req, res) => {
    const body = req.body as { command?: string; background?: boolean };
    if (!body?.command?.trim()) {
      res.status(400).json({ error: 'command is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await runCloudCommandStream({
        projectId: req.params.projectId,
        command: body.command.trim(),
        background: Boolean(body.background),
        onLog: (stream, line) => {
          sendEvent('log', { stream, line });
        },
      });
      sendEvent('done', { exitCode: result.exitCode });
      res.end();
    } catch (err) {
      const errObj = err as Error & { code?: string; envVar?: string };
      sendEvent('error', {
        message: errObj.message || 'Command execution failed.',
        code: errObj.code || 'EXEC_ERROR',
        envVar: errObj.envVar,
      });
      res.end();
    }
  });

  app.post('/api/cloud/workspaces/:projectId/dev-server', async (req, res) => {
    const body = req.body as { framework?: string };

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await startCloudDevServer({
        projectId: req.params.projectId,
        framework: body?.framework || 'React + Vite',
        onLog: (stream, line) => {
          sendEvent('log', { stream, line });
        },
      });
      sendEvent('done', { previewUrl: result.previewUrl });
      res.end();
    } catch (err) {
      const errObj = err as Error & { code?: string };
      sendEvent('error', {
        message: errObj.message || 'Failed to launch dev server.',
        code: errObj.code || 'DEV_SERVER_ERROR',
      });
      res.end();
    }
  });

  // --- Backend & Database Management System Routes ---

  app.get('/api/database/status', async (_req, res) => {
    const status = await supabaseProviderAdapter.getStatus();
    res.json({
      status,
      providers: getRegisteredDatabaseProviders(status.connected),
    });
  });

  app.post('/api/database/test-connection', async (_req, res) => {
    const status = await supabaseProviderAdapter.testConnection();
    res.json({
      status,
      providers: getRegisteredDatabaseProviders(status.connected),
    });
  });

  app.get('/api/database/api-usage', (_req, res) => {
    res.json({ metrics: getApiUsageMetrics() });
  });

  app.get('/api/database/tables', async (req, res) => {
    const schema = typeof req.query.schema === 'string' ? req.query.schema : undefined;
    try {
      const tables = await listLiveSchemaTables(schema);
      res.json({ tables });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/ddl-preview', (req, res) => {
    const body = req.body as {
      schema?: string;
      tableName?: string;
      columns?: ColumnDefinitionInput[];
      rlsEnabled?: boolean;
    };
    try {
      const ddl = buildCreateTableDdl({
        schema: body.schema || 'public',
        tableName: body.tableName || '',
        columns: body.columns || [],
        rlsEnabled: Boolean(body.rlsEnabled ?? true),
      });
      res.json({ ddl });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.post('/api/database/tables', async (req, res) => {
    const body = req.body as {
      schema?: string;
      tableName?: string;
      columns?: ColumnDefinitionInput[];
      rlsEnabled?: boolean;
    };
    try {
      const result = await executeLiveCreateTable({
        schema: body.schema || 'public',
        tableName: body.tableName || '',
        columns: body.columns || [],
        rlsEnabled: Boolean(body.rlsEnabled ?? true),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/rename', async (req, res) => {
    const body = req.body as { schema?: string; oldName?: string; newName?: string };
    try {
      const result = await executeLiveRenameTable(
        body.schema || 'public',
        body.oldName || '',
        body.newName || ''
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/drop', async (req, res) => {
    const body = req.body as { schema?: string; tableName?: string; approved?: boolean };
    try {
      const result = await executeLiveDropTable(
        body.schema || 'public',
        body.tableName || '',
        Boolean(body.approved)
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/columns', async (req, res) => {
    const body = req.body as { schema?: string; tableName?: string; column?: ColumnDefinitionInput };
    if (!body.column) {
      res.status(400).json({ error: 'Column definition is required.' });
      return;
    }
    try {
      const result = await executeLiveAddColumn(
        body.schema || 'public',
        body.tableName || '',
        body.column
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/rows/insert', async (req, res) => {
    const body = req.body as {
      schema?: string;
      tableName?: string;
      row?: Record<string, string | number | boolean | null>;
    };
    try {
      const result = await executeLiveInsertRow(
        body.schema || 'public',
        body.tableName || '',
        body.row || {}
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/rows/update', async (req, res) => {
    const body = req.body as {
      schema?: string;
      tableName?: string;
      pkColumn?: string;
      pkValue?: string | number;
      updates?: Record<string, string | number | boolean | null>;
    };
    try {
      const result = await executeLiveUpdateRow(
        body.schema || 'public',
        body.tableName || '',
        body.pkColumn || 'id',
        body.pkValue ?? '',
        body.updates || {}
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/rows/delete', async (req, res) => {
    const body = req.body as {
      schema?: string;
      tableName?: string;
      pkColumn?: string;
      pkValue?: string | number;
      approved?: boolean;
    };
    try {
      const result = await executeLiveDeleteRow(
        body.schema || 'public',
        body.tableName || '',
        body.pkColumn || 'id',
        body.pkValue ?? '',
        Boolean(body.approved)
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/sql/format', (req, res) => {
    const body = req.body as { sql?: string };
    res.json({ formattedSql: formatSqlQuery(body?.sql || '') });
  });

  app.post('/api/database/sql/analyze', (req, res) => {
    const body = req.body as { sql?: string };
    res.json(analyzeSqlSafety(body?.sql || ''));
  });

  app.post('/api/database/sql/execute', async (req, res) => {
    const body = req.body as { sql?: string; approvedDestructive?: boolean };
    try {
      const result = await executeLiveSql(body?.sql || '', Boolean(body?.approvedDestructive));
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & {
        status?: number;
        code?: string;
        destructiveStatements?: string[];
      };
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || 'SQL_ERROR',
        destructiveStatements: e.destructiveStatements,
      });
    }
  });

  app.post('/api/database/ai/generate', async (req, res) => {
    const body = req.body as {
      prompt?: string;
      targetSchema?: string;
      scopeName?: string;
      existingTables?: Array<{
        name: string;
        schema: string;
        columns: Array<{ name: string; type: string }>;
      }>;
    };

    if (!body?.prompt?.trim()) {
      res.status(400).json({ error: 'Prompt is required to generate a database schema.' });
      return;
    }

    try {
      const result = await generateAiDatabaseSchema({
        prompt: body.prompt,
        targetSchema: body.targetSchema || 'public',
        scopeName: body.scopeName || 'Workspace Database',
        existingTables: Array.isArray(body.existingTables) ? body.existingTables : [],
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string; envVar?: string };
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || 'AI_SCHEMA_ERROR',
        envVar: e.envVar,
      });
    }
  });

  app.post('/api/database/migrations/apply', async (req, res) => {
    const body = req.body as { name?: string; sql?: string; approvedDestructive?: boolean };
    if (!body?.sql?.trim()) {
      res.status(400).json({ error: 'Migration SQL is required.' });
      return;
    }
    try {
      const result = await applyLiveMigration({
        name: body.name || `migration_${Date.now()}`,
        sql: body.sql,
        approvedDestructive: Boolean(body.approvedDestructive),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & {
        status?: number;
        code?: string;
        destructiveStatements?: string[];
      };
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || 'MIGRATION_ERROR',
        destructiveStatements: e.destructiveStatements,
      });
    }
  });

  app.get('/api/database/auth/users', async (_req, res) => {
    try {
      const users = await listSupabaseUsers();
      res.json({ users });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'AUTH_ERROR' });
    }
  });

  app.post('/api/database/auth/users', async (req, res) => {
    const body = req.body as { email?: string; password?: string; emailConfirm?: boolean };
    try {
      const user = await createSupabaseUser({
        email: body.email || '',
        password: body.password || '',
        emailConfirm: body.emailConfirm,
      });
      res.json({ ok: true, user });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'AUTH_ERROR' });
    }
  });

  app.post('/api/database/auth/users/password', async (req, res) => {
    const body = req.body as { userId?: string; newPassword?: string };
    try {
      const result = await updateSupabaseUserPassword(body.userId || '', body.newPassword || '');
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'AUTH_ERROR' });
    }
  });

  app.post('/api/database/auth/users/delete', async (req, res) => {
    const body = req.body as { userId?: string; approved?: boolean };
    try {
      const result = await deleteSupabaseUser(body.userId || '', Boolean(body.approved));
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'AUTH_ERROR' });
    }
  });

  app.get('/api/database/storage/buckets', async (_req, res) => {
    try {
      const buckets = await listStorageBuckets();
      res.json({ buckets });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'STORAGE_ERROR' });
    }
  });

  app.post('/api/database/storage/buckets', async (req, res) => {
    const body = req.body as { name?: string; isPublic?: boolean; allowedMimeTypes?: string[] };
    try {
      const bucket = await createStorageBucket({
        name: body.name || '',
        isPublic: Boolean(body.isPublic),
        allowedMimeTypes: body.allowedMimeTypes,
      });
      res.json({ ok: true, bucket });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'STORAGE_ERROR' });
    }
  });

  app.get('/api/database/storage/objects', async (req, res) => {
    const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : '';
    try {
      const files = await listBucketObjects(bucket);
      res.json({ files });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'STORAGE_ERROR' });
    }
  });

  app.post('/api/database/storage/upload', async (req, res) => {
    const body = req.body as {
      bucket?: string;
      fileName?: string;
      contentBase64?: string;
      mimeType?: string;
    };
    try {
      const result = await uploadBucketObject({
        bucket: body.bucket || '',
        fileName: body.fileName || '',
        contentBase64: body.contentBase64 || '',
        mimeType: body.mimeType,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'STORAGE_ERROR' });
    }
  });

  app.post('/api/database/storage/delete', async (req, res) => {
    const body = req.body as { bucket?: string; fileName?: string; approved?: boolean };
    try {
      const result = await deleteBucketObject(
        body.bucket || '',
        body.fileName || '',
        Boolean(body.approved)
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'STORAGE_ERROR' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ProjectForge AI server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ProjectForge AI server:', err);
  process.exit(1);
});
