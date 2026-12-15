import dotenv from 'dotenv';
import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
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
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getExpectedOrigin,
  getRedirectUri,
  getSessionEntry,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from './server/oauthHelpers.ts';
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
import {
  compareRepoRefs,
  createGitHubRepository,
  createRepoBranch,
  deleteRepoBranch,
  fetchGitHubUser,
  getRepoFileContent,
  getRepoTree,
  importGitHubRepository,
  listRepoBranches,
  listRepoCommits,
  listUserRepositories,
  pullBranchWorkspaceSnapshot,
  pushWorkspaceChanges,
  setDefaultBranch,
} from './server/services/githubService.ts';
import { applyLiveMigration, generateAiDatabaseSchema } from './server/services/migrationService.ts';
import { analyzeSqlSafety, executeLiveSql, formatSqlQuery } from './server/services/sqlService.ts';
import {
  createStorageBucket,
  deleteBucketObject,
  listBucketObjects,
  listStorageBuckets,
  uploadBucketObject,
} from './server/services/storageService.ts';
import {
  adjustCreditsByAdmin,
  getAdminAnalyticsOverview,
  listUsersForAdmin,
  updatePlanLimitsByAdmin,
  updateUserAdminRole,
} from './server/services/adminService.ts';
import {
  getAuthenticatedUser,
  isAdminRole,
  isDatabaseAdmin,
  requireAdminSession,
  resolveWorkspaceUser,
} from './server/services/authSession.ts';
import { getUserBillingOverview } from './server/services/billingService.ts';
import {
  syncBillingToPostgresIfConfigured,
  type AdminRoleType,
  type BillingCycle,
  type PaymentProviderId,
  type PlanId,
} from './server/services/billingStore.ts';
import { getInvoiceByIdForUser } from './server/services/invoiceService.ts';
import {
  getPaymentProvidersStatus,
  handleRazorpayWebhook,
  handleStripeWebhook,
  initiateCheckout,
  issueRefundForPayment,
  verifyClientPaymentReturn,
} from './server/services/paymentService.ts';
import {
  cancelUserSubscription,
  downgradeToFreePlan,
  getAllPlans,
  renewUserSubscription,
} from './server/services/subscriptionService.ts';
import {
  assertAndRecordDeployment,
  assertCanCreateProject,
  assertCanUseAi,
  assertCanUseCloud,
  recordAiUsage,
  recordCloudUsage,
  syncProjectMetrics,
} from './server/services/usageService.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env.development.local'), quiet: true });
dotenv.config({ quiet: true });

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DESTRUCTIVE_APPROVAL_TTL_MS = 60_000;
const destructiveApprovals = new Map<string, { userId: string; fingerprint: string; expiresAt: number }>();
const DESTRUCTIVE_OPERATIONS = new Set([
  'sql.execute',
  'migration.apply',
  'table.drop',
  'row.delete',
  'auth.user.delete',
  'storage.file.delete',
]);

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== 'approvalToken' && key !== 'approved' && key !== 'approvedDestructive')
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function approvalFingerprint(operation: string, payload: unknown): string {
  return crypto.createHash('sha256').update(`${operation}:${stableJson(payload)}`).digest('hex');
}

function issueDestructiveApproval(userId: string, operation: string, payload: unknown): string {
  const now = Date.now();
  for (const [token, entry] of destructiveApprovals) {
    if (entry.expiresAt <= now) destructiveApprovals.delete(token);
  }
  if (destructiveApprovals.size >= 10_000) {
    const oldest = destructiveApprovals.keys().next().value;
    if (oldest) destructiveApprovals.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  destructiveApprovals.set(token, {
    userId,
    fingerprint: approvalFingerprint(operation, payload),
    expiresAt: now + DESTRUCTIVE_APPROVAL_TTL_MS,
  });
  return token;
}

function consumeDestructiveApproval(
  token: unknown,
  userId: string,
  operation: string,
  payload: unknown
): boolean {
  if (typeof token !== 'string') return false;
  const approval = destructiveApprovals.get(token);
  destructiveApprovals.delete(token);
  return Boolean(
    approval && approval.userId === userId && approval.expiresAt > Date.now() &&
    approval.fingerprint === approvalFingerprint(operation, payload)
  );
}

function requireDestructiveApproval(
  req: express.Request,
  res: express.Response,
  operation: string,
  payload: unknown
): boolean {
  const administrator = res.locals.databaseAdministrator as { userId: string } | undefined;
  const body = req.body as { approvalToken?: unknown };
  if (administrator && consumeDestructiveApproval(body?.approvalToken, administrator.userId, operation, payload)) {
    return true;
  }
  res.status(409).json({
    error: 'Request a new, operation-specific administrator confirmation before retrying.',
    code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
  });
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  void syncBillingToPostgresIfConfigured();
  app.use('/api/billing/webhooks/stripe', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/billing/webhooks/razorpay', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/database/storage/upload', express.json({ limit: '8mb' }));
  app.use('/api/github/repos', express.json({ limit: '10mb' }));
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

  app.use('/api/database', async (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !requireAllowedOrigin(req, res)) return;
    const administrator = await requireAdminSession(req, res);
    if (!administrator) return;
    res.locals.databaseAdministrator = administrator;
    next();
  });

  const attachWorkspaceUser: express.RequestHandler = async (req, res, next) => {
    const workspaceUser = await resolveWorkspaceUser(req, res);
    if (!workspaceUser) return;
    res.locals.workspaceUser = workspaceUser;
    next();
  };
  app.use('/api/ai/chat', attachWorkspaceUser);
  app.use('/api/cloud/workspaces', attachWorkspaceUser);
  app.use([
    '/api/billing/overview',
    '/api/billing/subscription',
    '/api/billing/checkout',
    '/api/billing/verify-payment',
    '/api/billing/invoices',
    '/api/usage',
  ], attachWorkspaceUser);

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

    const wsUser = res.locals.workspaceUser;
    const providerId = body.modelId.startsWith('gpt-')
      ? 'openai'
      : body.modelId.startsWith('claude-')
        ? 'anthropic'
        : 'gemini';

    try {
      assertCanUseAi(wsUser.userId, body.modelId, providerId);
    } catch (limitErr) {
      const e = limitErr as Error & { status?: number; code?: string };
      res.status(e.status || 402).json({
        error: e.message,
        code: e.code || 'USAGE_LIMIT_EXCEEDED',
      });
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

    let outputChars = 0;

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
          outputChars += delta.length;
          sendEvent('chunk', { delta });
        },
      });
      if (outputChars > 0) {
        recordAiUsage({
          userId: wsUser.userId,
          modelId: body.modelId,
          providerId,
          inputChars: body.prompt.trim().length,
          outputChars,
        });
      }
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

    const wsUser = res.locals.workspaceUser;
    try {
      assertCanUseCloud(wsUser.userId);
      const workspace = await startCloudWorkspace({
        projectId: body.projectId,
        projectName: body.projectName || 'Workspace',
        framework: body.framework || 'React + Vite',
        providerId: body.providerId === 'daytona' ? 'daytona' : 'e2b',
        files: body.files,
      });
      recordCloudUsage(wsUser.userId, 1);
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

    const wsUser = res.locals.workspaceUser;
    try {
      assertCanUseCloud(wsUser.userId);
    } catch (limitErr) {
      const e = limitErr as Error & { status?: number; code?: string };
      res.status(e.status || 402).json({ error: e.message, code: e.code || 'CLOUD_LIMIT_EXCEEDED' });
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

    const startedAt = Date.now();
    try {
      const result = await runCloudCommandStream({
        projectId: req.params.projectId,
        command: body.command.trim(),
        background: Boolean(body.background),
        onLog: (stream, line) => {
          sendEvent('log', { stream, line });
        },
      });
      const elapsedMinutes = Math.max(0.1, (Date.now() - startedAt) / 60000);
      recordCloudUsage(wsUser.userId, elapsedMinutes);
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

  app.post('/api/database/destructive-confirmations', (req, res) => {
    const administrator = res.locals.databaseAdministrator as { userId: string } | undefined;
    const body = req.body as { operation?: string; payload?: unknown };
    if (!administrator || !body?.operation || !DESTRUCTIVE_OPERATIONS.has(body.operation)) {
      res.status(400).json({ error: 'A supported database operation is required.', code: 'INVALID_APPROVAL_REQUEST' });
      return;
    }
    if (!body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) {
      res.status(400).json({ error: 'A specific operation payload is required.', code: 'INVALID_APPROVAL_REQUEST' });
      return;
    }
    const token = issueDestructiveApproval(administrator.userId, body.operation, body.payload);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token, expiresInMs: DESTRUCTIVE_APPROVAL_TTL_MS });
  });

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
    const body = req.body as { schema?: string; tableName?: string; approvalToken?: string };
    const operationPayload = { schema: body.schema, tableName: body.tableName };
    if (!requireDestructiveApproval(req, res, 'table.drop', operationPayload)) return;
    try {
      const result = await executeLiveDropTable(
        body.schema || 'public',
        body.tableName || '',
        true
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
      approvalToken?: string;
    };
    const operationPayload = {
      schema: body.schema,
      tableName: body.tableName,
      pkColumn: body.pkColumn,
      pkValue: body.pkValue,
    };
    if (!requireDestructiveApproval(req, res, 'row.delete', operationPayload)) return;
    try {
      const result = await executeLiveDeleteRow(
        body.schema || 'public',
        body.tableName || '',
        body.pkColumn || 'id',
        body.pkValue ?? '',
        true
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
    const body = req.body as { sql?: string; approvalToken?: string };
    const sql = body?.sql || '';
    const safety = analyzeSqlSafety(sql);
    if (safety.isDestructive && !requireDestructiveApproval(req, res, 'sql.execute', { sql })) return;
    try {
      const result = await executeLiveSql(sql, safety.isDestructive);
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
    const body = req.body as { name?: string; sql?: string; approvalToken?: string };
    if (!body?.sql?.trim()) {
      res.status(400).json({ error: 'Migration SQL is required.' });
      return;
    }
    const name = body.name || `migration_${Date.now()}`;
    const safety = analyzeSqlSafety(body.sql);
    if (safety.isDestructive && !requireDestructiveApproval(req, res, 'migration.apply', { name, sql: body.sql })) return;
    try {
      const result = await applyLiveMigration({
        name,
        sql: body.sql,
        approvedDestructive: safety.isDestructive,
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
    const body = req.body as { userId?: string; approvalToken?: string };
    const operationPayload = { userId: body.userId };
    if (!requireDestructiveApproval(req, res, 'auth.user.delete', operationPayload)) return;
    try {
      const result = await deleteSupabaseUser(body.userId || '', true);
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
    const body = req.body as { bucket?: string; fileName?: string; approvalToken?: string };
    const operationPayload = { bucket: body.bucket, fileName: body.fileName };
    if (!requireDestructiveApproval(req, res, 'storage.file.delete', operationPayload)) return;
    try {
      const result = await deleteBucketObject(
        body.bucket || '',
        body.fileName || '',
        true
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'STORAGE_ERROR' });
    }
  });

  // --- GitHub OAuth & Repository Integration Routes ---

  const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
  const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
  const GITHUB_SCOPE = 'repo read:user user:email';

  const BASE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };

  const STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  function requireGitHubToken(req: express.Request, res: express.Response): string | null {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sid);
    if (!token) {
      res.status(401).json({
        error: 'GitHub account is not connected. Authorize GitHub OAuth to run live repository operations.',
        code: 'GITHUB_NOT_CONNECTED',
      });
      return null;
    }
    return token;
  }

  function requireAllowedOrigin(req: express.Request, res: express.Response): boolean {
    const origin = req.headers.origin;
    if (!origin) {
      if (process.env['NODE_ENV'] !== 'production') return true;
      res.status(403).json({ error: 'Forbidden origin' });
      return false;
    }
    const expected = getExpectedOrigin();
    const dynamicHost = `${req.protocol}://${req.headers.host}`;
    if (
      origin === expected ||
      origin === dynamicHost ||
      origin === 'http://localhost:3000' ||
      origin === 'http://127.0.0.1:3000'
    ) {
      return true;
    }
    console.log('ORIGIN REJECTED:', origin, 'expected:', expected, 'dynamicHost:', dynamicHost);
    res.status(403).json({ error: 'Forbidden origin' });
    return false;
  }

  app.get('/api/github/auth/status', (req, res) => {
    const clientIdConfigured = Boolean(process.env['GITHUB_CLIENT_ID']?.trim());
    const clientSecretConfigured = Boolean(process.env['GITHUB_CLIENT_SECRET']?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSessionEntry(sid);
    res.json({
      configured: clientIdConfigured && clientSecretConfigured,
      clientIdConfigured,
      clientSecretConfigured,
      connected: Boolean(session),
      user: session?.user ?? null,
      callbackUrl: getRedirectUri('/auth/callback'),
    });
  });

  app.get('/api/integrations/status', async (req, res) => {
    const supabaseStatus = await supabaseProviderAdapter.getStatus();
    const clientIdConfigured = Boolean(process.env['GITHUB_CLIENT_ID']?.trim());
    const clientSecretConfigured = Boolean(process.env['GITHUB_CLIENT_SECRET']?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSessionEntry(sid);

    res.json({
      supabase: {
        ...supabaseStatus,
        providers: getRegisteredDatabaseProviders(supabaseStatus.connected),
      },
      github: {
        configured: clientIdConfigured && clientSecretConfigured,
        clientIdConfigured,
        clientSecretConfigured,
        connected: Boolean(session),
        user: session?.user ?? null,
        callbackUrl: getRedirectUri('/auth/callback'),
      },
      aiProviders: getProviderCatalogWithStatus(),
      cloudProviders: getCloudProvidersStatus(),
      paymentProviders: getPaymentProvidersStatus(),
    });
  });

  app.get('/api/github/auth/url', (_req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
    const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error:
          'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
        code: 'GITHUB_OAUTH_NOT_CONFIGURED',
        callbackUrl: getRedirectUri('/auth/callback'),
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      scope: GITHUB_SCOPE,
      state,
    });
    res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res, next) => {
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    if (!state) {
      next();
      return;
    }
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
      return;
    }

    try {
      const tokenResp = await fetch(GITHUB_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: process.env['GITHUB_CLIENT_ID'] || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const ghUser = await fetchGitHubUser(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSessionToken(sessionId, tokenData.access_token, ghUser);

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            err instanceof Error ? err.message : 'GitHub token exchange failed'
          )
        );
    }
  });

  app.post('/api/github/auth/logout', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSessionToken(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.get('/api/github/repos', async (req, res) => {
    const token = requireGitHubToken(req, res);
    if (!token) return;
    try {
      const repos = await listUserRepositories(token);
      res.json({ repos });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.post('/api/github/repos', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body as { name?: string; description?: string; isPrivate?: boolean };
    try {
      const repo = await createGitHubRepository(token, {
        name: body?.name || '',
        description: body?.description,
        isPrivate: Boolean(body?.isPrivate),
        autoInit: true,
      });
      res.json({ ok: true, repo });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.post('/api/github/repos/import', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body as { fullName?: string };
    try {
      const repo = await importGitHubRepository(token, body?.fullName || '');
      res.json({ ok: true, repo });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/branches', async (req, res) => {
    const token = requireGitHubToken(req, res);
    if (!token) return;
    try {
      const branches = await listRepoBranches(token, req.params.owner, req.params.repo);
      res.json({ branches });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.post('/api/github/repos/:owner/:repo/branches', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body as { branchName?: string; fromBranch?: string };
    try {
      const branch = await createRepoBranch(
        token,
        req.params.owner,
        req.params.repo,
        body?.branchName || '',
        body?.fromBranch || 'main'
      );
      res.json({ ok: true, branch });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.delete('/api/github/repos/:owner/:repo/branches/:branch', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const approved = req.query['approved'] === 'true' || Boolean((req.body as { approved?: boolean })?.approved);
    try {
      const result = await deleteRepoBranch(
        token,
        req.params.owner,
        req.params.repo,
        req.params.branch,
        approved
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.patch('/api/github/repos/:owner/:repo/default-branch', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body as { branch?: string };
    try {
      const repo = await setDefaultBranch(
        token,
        req.params.owner,
        req.params.repo,
        body?.branch || ''
      );
      res.json({ ok: true, repo });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/commits', async (req, res) => {
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const branch = typeof req.query['branch'] === 'string' ? req.query['branch'] : 'main';
    try {
      const commits = await listRepoCommits(token, req.params.owner, req.params.repo, branch);
      res.json({ commits });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/tree', async (req, res) => {
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const branch = typeof req.query['branch'] === 'string' ? req.query['branch'] : 'main';
    try {
      const tree = await getRepoTree(token, req.params.owner, req.params.repo, branch);
      res.json(tree);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/file', async (req, res) => {
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const filePath = typeof req.query['path'] === 'string' ? req.query['path'] : '';
    const ref = typeof req.query['ref'] === 'string' ? req.query['ref'] : 'main';
    try {
      const file = await getRepoFileContent(token, req.params.owner, req.params.repo, filePath, ref);
      res.json(file);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/compare', async (req, res) => {
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const base = typeof req.query['base'] === 'string' ? req.query['base'] : 'main';
    const head = typeof req.query['head'] === 'string' ? req.query['head'] : 'main';
    try {
      const comparison = await compareRepoRefs(
        token,
        req.params.owner,
        req.params.repo,
        base,
        head
      );
      res.json(comparison);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.post('/api/github/repos/:owner/:repo/pull', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body as { branch?: string };
    try {
      const snapshot = await pullBranchWorkspaceSnapshot(
        token,
        req.params.owner,
        req.params.repo,
        body?.branch || 'main'
      );
      res.json({ ok: true, ...snapshot });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  app.post('/api/github/repos/:owner/:repo/push', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body as {
      branch?: string;
      commitMessage?: string;
      files?: Array<{ path: string; content: string }>;
      deletedPaths?: string[];
      expectedParentSha?: string;
      approvedDestructive?: boolean;
    };
    try {
      const result = await pushWorkspaceChanges(token, {
        owner: req.params.owner,
        repo: req.params.repo,
        branch: body?.branch || 'main',
        commitMessage: body?.commitMessage || '',
        files: Array.isArray(body?.files) ? body.files : [],
        deletedPaths: Array.isArray(body?.deletedPaths) ? body.deletedPaths : [],
        expectedParentSha: body?.expectedParentSha,
        approvedDestructive: Boolean(body?.approvedDestructive),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'GITHUB_API_ERROR' });
    }
  });

  // --- User Session & RBAC Routes ---

  app.get('/api/auth/session', async (req, res) => {
    res.clearCookie('pf_user_session', BASE_COOKIE_OPTIONS);
    const user = await getAuthenticatedUser(req);
    if (!user?.email) {
      res.status(401).json({ authenticated: false, user: null, error: 'A valid Supabase session is required.' });
      return;
    }

    const isAdmin = isDatabaseAdmin(user);
    const metadata = user.app_metadata as { role?: unknown; roles?: unknown } | undefined;
    const roles = Array.isArray(metadata?.roles) ? metadata.roles : [];
    const role = metadata?.role === 'super_admin' || roles.includes('super_admin')
      ? 'super_admin'
      : isAdmin ? 'admin' : 'user';

    res.json({
      authenticated: true,
      user: {
        userId: user.id,
        email: user.email,
        displayName: String(user.user_metadata?.display_name ?? user.user_metadata?.full_name ?? user.email),
        role,
        isAdmin,
      },
    });
  });

  app.all('/api/auth/session', (_req, res) => {
    res.status(405).json({ error: 'Session creation is handled only by Supabase Auth.' });
  });

  app.all('/api/auth/logout', (_req, res) => {
    res.status(405).json({ error: 'Sign out through the Supabase Auth client.' });
  });

  // --- SaaS Billing, Subscriptions, Usage Metering & Payment Routes ---

  app.get('/api/billing/plans', (_req, res) => {
    res.json({
      plans: getAllPlans().filter((p) => p.isActive),
      paymentProviders: getPaymentProvidersStatus(),
    });
  });

  app.get('/api/billing/overview', (req, res) => {
    const wsUser = res.locals.workspaceUser;
    const overview = getUserBillingOverview(wsUser.userId, wsUser.email);
    res.json({
      ...overview,
      user: {
        userId: wsUser.userId,
        email: wsUser.email,
        displayName: wsUser.displayName,
        role: wsUser.role,
        isAdmin: isAdminRole(wsUser),
      },
    });
  });

  app.post('/api/billing/subscription/downgrade-free', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    const subscription = downgradeToFreePlan(wsUser.userId, wsUser.email);
    res.json({ ok: true, subscription });
  });

  app.post('/api/billing/subscription/cancel', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    const body = req.body as { immediate?: boolean };
    try {
      const subscription = cancelUserSubscription({
        userId: wsUser.userId,
        userEmail: wsUser.email,
        immediate: Boolean(body?.immediate),
      });
      res.json({ ok: true, subscription });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.post('/api/billing/subscription/renew', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    try {
      const subscription = renewUserSubscription(wsUser.userId, wsUser.email);
      res.json({ ok: true, subscription });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });

  app.post('/api/billing/checkout', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    const body = req.body as {
      planId?: PlanId;
      billingCycle?: BillingCycle;
      provider?: PaymentProviderId;
    };

    if (!body?.planId || !body?.provider) {
      res.status(400).json({ error: 'planId and provider (stripe or razorpay) are required.' });
      return;
    }

    try {
      const checkout = await initiateCheckout({
        userId: wsUser.userId,
        userEmail: wsUser.email,
        planId: body.planId,
        billingCycle: body.billingCycle === 'yearly' ? 'yearly' : 'monthly',
        provider: body.provider === 'razorpay' ? 'razorpay' : 'stripe',
      });
      res.json({ ok: true, checkout });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string; provider?: string; missingEnvVars?: string[] };
      res.status(e.status || 500).json({
        error: e.message,
        code: e.code || 'CHECKOUT_ERROR',
        provider: e.provider,
        missingEnvVars: e.missingEnvVars,
      });
    }
  });

  app.post('/api/billing/verify-payment', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    const body = req.body as {
      provider?: PaymentProviderId;
      orderOrSessionId?: string;
      payload?: Record<string, string>;
    };

    if (!body?.provider || !body?.orderOrSessionId) {
      res.status(400).json({ error: 'provider and orderOrSessionId are required for verification.' });
      return;
    }

    try {
      const result = await verifyClientPaymentReturn({
        userId: wsUser.userId,
        provider: body.provider === 'razorpay' ? 'razorpay' : 'stripe',
        orderOrSessionId: body.orderOrSessionId,
        payload: body.payload ?? {},
      });
      res.status(result.verified ? 200 : 402).json(result);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'VERIFICATION_ERROR' });
    }
  });

  app.get('/api/billing/invoices/:invoiceId', (req, res) => {
    const wsUser = res.locals.workspaceUser;
    const invoice = getInvoiceByIdForUser(req.params.invoiceId, wsUser.userId, isAdminRole(wsUser));
    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    res.json({ invoice });
  });

  app.post('/api/usage/sync-metrics', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    const body = req.body as { projectCount?: number; storageMb?: number };
    const usage = syncProjectMetrics({
      userId: wsUser.userId,
      projectCount: body?.projectCount,
      storageMb: body?.storageMb,
    });
    res.json({ ok: true, usage });
  });

  app.post('/api/usage/check-project', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    const body = req.body as { currentCount?: number };
    try {
      assertCanCreateProject(wsUser.userId, Number(body?.currentCount ?? 0));
      res.json({ ok: true, allowed: true });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({ ok: false, error: e.message, code: e.code });
    }
  });

  app.post('/api/usage/record-deployment', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = res.locals.workspaceUser;
    try {
      const usage = assertAndRecordDeployment(wsUser.userId);
      res.json({ ok: true, usage });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({ ok: false, error: e.message, code: e.code });
    }
  });

  // Payment Webhooks (raw Buffer signature verification, idempotent processing)
  app.post('/api/billing/webhooks/stripe', async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {}));
      const sig = req.headers['stripe-signature'] as string | undefined;
      const result = await handleStripeWebhook(rawBody, sig);
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });

  app.post('/api/billing/webhooks/razorpay', async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {}));
      const sig = req.headers['x-razorpay-signature'] as string | undefined;
      const result = await handleRazorpayWebhook(rawBody, sig);
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });

  // --- Administrator-Only Routes (Strict RBAC) ---

  app.get('/api/admin/overview', async (req, res) => {
    const admin = await requireAdminSession(req, res);
    if (!admin) return;
    res.json(getAdminAnalyticsOverview());
  });

  app.get('/api/admin/users', async (req, res) => {
    const admin = await requireAdminSession(req, res);
    if (!admin) return;
    res.json({ users: listUsersForAdmin() });
  });

  app.post('/api/admin/users/:userId/role', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = await requireAdminSession(req, res);
    if (!admin) return;
    const body = req.body as { role?: AdminRoleType };
    if (!body?.role || !['user', 'admin', 'super_admin'].includes(body.role)) {
      res.status(400).json({ error: 'Valid role (user, admin, super_admin) is required.' });
      return;
    }
    try {
      const updated = updateUserAdminRole({
        targetUserId: req.params.userId,
        nextRole: body.role,
        actorUserId: admin.userId,
        actorEmail: admin.email,
      });
      res.json({ ok: true, user: updated });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.post('/api/admin/users/:userId/credits', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = await requireAdminSession(req, res);
    if (!admin) return;
    const body = req.body as { delta?: number; reason?: string };
    try {
      const balance = adjustCreditsByAdmin({
        targetUserId: req.params.userId,
        delta: Number(body?.delta ?? 0),
        reason: body?.reason || '',
        actorEmail: admin.email,
      });
      res.json({ ok: true, balance });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.patch('/api/admin/plans/:planId', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = await requireAdminSession(req, res);
    if (!admin) return;
    try {
      const plan = updatePlanLimitsByAdmin(
        req.params.planId as PlanId,
        req.body as Record<string, unknown>
      );
      res.json({ ok: true, plan });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.post('/api/admin/payments/:paymentId/refund', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = await requireAdminSession(req, res);
    if (!admin) return;
    const body = req.body as { reason?: string };
    try {
      const payment = await issueRefundForPayment(req.params.paymentId, body?.reason);
      res.json({ ok: true, payment });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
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
