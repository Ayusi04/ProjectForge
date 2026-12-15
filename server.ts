import 'dotenv/config';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import path from 'path';
import {
  isProductionRuntime,
  isServerlessRuntime,
  isVercelRuntime,
} from './server/config/runtime.ts';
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
  createAuthMiddlewares,
  decodeJwtExpirySeconds,
  isAdminAuthUser,
  revokeAccessToken,
  type RoleResolver,
  type TokenVerifier,
} from './server/middleware/authMiddleware.ts';
import {
  consumeDestructiveChallenge,
  createRateLimiter,
  issueDestructiveChallenge,
} from './server/services/securityMiddleware.ts';
import {
  getSupabaseAdminClient,
  getSupabaseEnvFlags,
} from './server/services/supabaseService.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  deleteSessionTokensForUser,
  getRedirectUri,
  getSessionEntryForUser,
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
import { getUserBillingOverview } from './server/services/billingService.ts';
import {
  syncBillingToPostgresIfConfigured,
  type AdminRoleType,
  type BillingCycle,
  type PaymentProviderId,
  type PlanId,
} from './server/services/billingStore.ts';
import { getInvoiceWithAccessCheck } from './server/services/invoiceService.ts';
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
import {
  createWorkspaceService,
  type WorkspaceService,
} from './server/services/workspaceService.ts';

export interface CreateAppOptions {
  verifyToken?: TokenVerifier;
  resolveUserRole?: RoleResolver;
  workspaceStore?: WorkspaceService;
}

export function createApp(options?: CreateAppOptions): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use('/api/billing/webhooks/stripe', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/billing/webhooks/razorpay', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/database/storage/upload', express.json({ limit: '8mb' }));
  app.use('/api/github/repos', express.json({ limit: '10mb' }));
  app.use('/api/projects', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '2mb' }));

  const workspaceService = options?.workspaceStore ?? createWorkspaceService();

  const { requireAuth, requireAdmin } = createAuthMiddlewares(options);
  const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
  const adminRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

  function requireAllowedOrigin(req: express.Request, res: express.Response): boolean {
    const origin = req.headers.origin;
    if (!origin) {
      if (!isProductionRuntime() && !isServerlessRuntime()) return true;
      res.status(403).json({ error: 'Forbidden origin' });
      return false;
    }
    if (isAllowedRequestOrigin(origin)) {
      return true;
    }
    res.status(403).json({ error: 'Forbidden origin' });
    return false;
  }

  app.use('/api/auth', authRateLimiter);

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

  app.get('/api/auth/config', (_req, res) => {
    const flags = getSupabaseEnvFlags();
    res.json({
      configured: flags.urlConfigured && flags.anonKeyConfigured,
      url: flags.url || null,
      anonKey: flags.anonKey || null,
    });
  });

  app.get('/api/ai/providers', requireAuth, (_req, res) => {
    res.json({
      defaultProvider: 'gemini',
      defaultModelId: DEFAULT_AI_MODEL_ID,
      providers: getProviderCatalogWithStatus(),
    });
  });

  app.post('/api/ai/chat', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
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

    const wsUser = req.authUser!;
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

  app.post('/api/preview/bundle', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { files?: PreviewInputFile[] };
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ ok: false, error: 'Missing workspace files array.' });
      return;
    }
    const result = await bundleProjectPreview(body.files);
    res.status(result.ok ? 200 : 422).json(result);
  });

  // --- Cloud Execution Engine Routes ---

  app.get('/api/cloud/providers', requireAuth, (_req, res) => {
    const providers = getCloudProvidersStatus();
    res.json({
      configured: providers.some((p) => p.configured),
      providers,
    });
  });

  app.get('/api/cloud/workspaces/:projectId', requireAuth, (req, res) => {
    try {
      const snapshot = getWorkspaceSnapshot(req.params.projectId, req.authUser!.userId);
      res.json({ workspace: snapshot });
    } catch (err) {
      const errObj = err as Error & { status?: number; code?: string };
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code || 'WORKSPACE_ERROR',
      });
    }
  });

  app.post('/api/cloud/workspaces/start', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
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

    const wsUser = req.authUser!;
    try {
      assertCanUseCloud(wsUser.userId);
      const workspace = await startCloudWorkspace({
        projectId: body.projectId,
        ownerUserId: wsUser.userId,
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

  app.post('/api/cloud/workspaces/:projectId/stop', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const workspace = await stopCloudWorkspace(req.params.projectId, req.authUser!.userId);
      res.json({ workspace });
    } catch (err) {
      const errObj = err as Error & { status?: number; code?: string };
      res.status(errObj.status || 500).json({
        error: err instanceof Error ? err.message : 'Failed to stop cloud workspace.',
        code: errObj.code,
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/sync', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { files?: CloudFileInput[] };
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ error: 'files array is required.' });
      return;
    }
    try {
      const result = await syncCloudWorkspaceFiles(
        req.params.projectId,
        req.authUser!.userId,
        body.files
      );
      res.json(result);
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number };
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code,
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/exec', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { command?: string; background?: boolean };
    if (!body?.command?.trim()) {
      res.status(400).json({ error: 'command is required.' });
      return;
    }

    const wsUser = req.authUser!;
    try {
      getWorkspaceSnapshot(req.params.projectId, wsUser.userId);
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
        ownerUserId: wsUser.userId,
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

  app.post('/api/cloud/workspaces/:projectId/dev-server', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { framework?: string };
    const wsUser = req.authUser!;

    try {
      getWorkspaceSnapshot(req.params.projectId, wsUser.userId);
    } catch (ownErr) {
      const e = ownErr as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({ error: e.message, code: e.code || 'WORKSPACE_FORBIDDEN' });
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
      const result = await startCloudDevServer({
        projectId: req.params.projectId,
        ownerUserId: wsUser.userId,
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

  // --- Backend & Database Management System Routes (Admin-Only + Destructive Challenge) ---

  app.use('/api/database', adminRateLimiter, requireAuth, requireAdmin);

  const getChallengeTokenFromRequest = (req: express.Request): string | undefined => {
    const headerVal = req.headers['x-destructive-confirmation'];
    if (typeof headerVal === 'string' && headerVal.trim()) return headerVal.trim();
    const bodyVal = (req.body as { challengeToken?: unknown })?.challengeToken;
    return typeof bodyVal === 'string' && bodyVal.trim() ? bodyVal.trim() : undefined;
  };

  app.post('/api/database/destructive-challenge', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { action?: string; target?: string };
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const target = typeof body?.target === 'string' ? body.target.trim() : '';
    if (!action || !target) {
      res.status(400).json({ error: 'Both action and target are required to issue confirmation.' });
      return;
    }
    const challenge = issueDestructiveChallenge({
      userId: req.authUser!.userId,
      action,
      target,
    });
    res.json({ ok: true, ...challenge });
  });

  app.get('/api/database/status', async (_req, res) => {
    const status = await supabaseProviderAdapter.getStatus();
    res.json({
      status,
      providers: getRegisteredDatabaseProviders(status.connected),
    });
  });

  app.post('/api/database/test-connection', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { schema?: string; tableName?: string; challengeToken?: string };
    const schema = body.schema || 'public';
    const tableName = body.tableName || '';
    const challenge = consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser!.userId,
      action: 'tables.drop',
      target: `${schema}.${tableName}`,
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes('different user') ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      });
      return;
    }
    try {
      const result = await executeLiveDropTable(schema, tableName, true);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/tables/columns', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as {
      schema?: string;
      tableName?: string;
      pkColumn?: string;
      pkValue?: string | number;
      challengeToken?: string;
    };
    const schema = body.schema || 'public';
    const tableName = body.tableName || '';
    const pkColumn = body.pkColumn || 'id';
    const pkValue = body.pkValue ?? '';
    const challenge = consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser!.userId,
      action: 'tables.rows.delete',
      target: `${schema}.${tableName}.${pkColumn}:${String(pkValue)}`,
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes('different user') ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      });
      return;
    }
    try {
      const result = await executeLiveDeleteRow(schema, tableName, pkColumn, pkValue, true);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'DB_ERROR' });
    }
  });

  app.post('/api/database/sql/format', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { sql?: string };
    res.json({ formattedSql: formatSqlQuery(body?.sql || '') });
  });

  app.post('/api/database/sql/analyze', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { sql?: string };
    res.json(analyzeSqlSafety(body?.sql || ''));
  });

  app.post('/api/database/sql/execute', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { sql?: string; challengeToken?: string };
    const rawSql = (body?.sql || '').trim();
    const safety = analyzeSqlSafety(rawSql);
    let serverApproved = false;
    if (safety.isDestructive) {
      const challenge = consumeDestructiveChallenge({
        challengeToken: getChallengeTokenFromRequest(req),
        userId: req.authUser!.userId,
        action: 'sql.execute',
        target: rawSql,
      });
      if (!challenge.ok) {
        res.status(challenge.reason.includes('different user') ? 403 : 409).json({
          ok: false,
          error: challenge.reason,
          code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
          destructiveStatements: safety.destructiveStatements,
        });
        return;
      }
      serverApproved = true;
    }

    try {
      const result = await executeLiveSql(rawSql, serverApproved);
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { name?: string; sql?: string; challengeToken?: string };
    const rawSql = (body?.sql || '').trim();
    if (!rawSql) {
      res.status(400).json({ error: 'Migration SQL is required.' });
      return;
    }

    const safety = analyzeSqlSafety(rawSql);
    let serverApproved = false;
    if (safety.isDestructive) {
      const challenge = consumeDestructiveChallenge({
        challengeToken: getChallengeTokenFromRequest(req),
        userId: req.authUser!.userId,
        action: 'migrations.apply',
        target: rawSql,
      });
      if (!challenge.ok) {
        res.status(challenge.reason.includes('different user') ? 403 : 409).json({
          ok: false,
          error: challenge.reason,
          code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
          destructiveStatements: safety.destructiveStatements,
        });
        return;
      }
      serverApproved = true;
    }

    try {
      const result = await applyLiveMigration({
        name: body.name || `migration_${Date.now()}`,
        sql: rawSql,
        approvedDestructive: serverApproved,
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { userId?: string; challengeToken?: string };
    const targetUserId = (body.userId || '').trim();
    const challenge = consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser!.userId,
      action: 'auth.users.delete',
      target: targetUserId,
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes('different user') ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      });
      return;
    }
    try {
      const result = await deleteSupabaseUser(targetUserId, true);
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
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
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { bucket?: string; fileName?: string; challengeToken?: string };
    const bucket = body.bucket || '';
    const fileName = body.fileName || '';
    const challenge = consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser!.userId,
      action: 'storage.delete',
      target: `${bucket}/${fileName}`,
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes('different user') ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      });
      return;
    }
    try {
      const result = await deleteBucketObject(bucket, fileName, true);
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
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return null;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const { entry, forbidden } = getSessionEntryForUser(sid, authUser.userId);
    if (forbidden) {
      res.status(403).json({
        error: 'Forbidden: GitHub session belongs to a different user.',
        code: 'GITHUB_SESSION_FORBIDDEN',
      });
      return null;
    }
    if (!entry?.accessToken) {
      res.status(401).json({
        error: 'GitHub account is not connected. Authorize GitHub OAuth to run live repository operations.',
        code: 'GITHUB_NOT_CONNECTED',
      });
      return null;
    }
    return entry.accessToken;
  }

  app.use('/api/github', requireAuth);

  app.get('/api/github/auth/status', (req, res) => {
    const clientIdConfigured = Boolean(process.env['GITHUB_CLIENT_ID']?.trim());
    const clientSecretConfigured = Boolean(process.env['GITHUB_CLIENT_SECRET']?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const { entry: session } = getSessionEntryForUser(sid, req.authUser!.userId);
    res.json({
      configured: clientIdConfigured && clientSecretConfigured,
      clientIdConfigured,
      clientSecretConfigured,
      connected: Boolean(session),
      user: session?.user ?? null,
      callbackUrl: getRedirectUri('/auth/callback', req),
    });
  });

  app.get('/api/integrations/status', requireAuth, async (req, res) => {
    const supabaseStatus = await supabaseProviderAdapter.getStatus();
    const clientIdConfigured = Boolean(process.env['GITHUB_CLIENT_ID']?.trim());
    const clientSecretConfigured = Boolean(process.env['GITHUB_CLIENT_SECRET']?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const { entry: session } = getSessionEntryForUser(sid, req.authUser!.userId);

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
        callbackUrl: getRedirectUri('/auth/callback', req),
      },
      aiProviders: getProviderCatalogWithStatus(),
      cloudProviders: getCloudProvidersStatus(),
      paymentProviders: getPaymentProvidersStatus(),
    });
  });

  app.get('/api/github/auth/url', (req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
    const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error:
          'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
        code: 'GITHUB_OAUTH_NOT_CONFIGURED',
        callbackUrl: getRedirectUri('/auth/callback', req),
      });
      return;
    }

    const { state, nonce } = createOAuthState(req.authUser!.userId);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback', req),
      scope: GITHUB_SCOPE,
      state,
    });
    res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    const consumed = consumeOAuthState(state, stateNonce);
    if (error || !code || !consumed.valid) {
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
          redirect_uri: getRedirectUri('/auth/callback', req),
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
      saveSessionToken(sessionId, tokenData.access_token, ghUser, consumed.ownerUserId);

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
    const { forbidden } = getSessionEntryForUser(sid, req.authUser!.userId);
    if (forbidden) {
      res.status(403).json({
        error: 'Forbidden: GitHub session belongs to a different user.',
        code: 'GITHUB_SESSION_FORBIDDEN',
      });
      return;
    }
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

  app.get('/api/auth/session', requireAuth, (req, res) => {
    const user = req.authUser!;
    res.json({
      authenticated: true,
      user: {
        userId: user.userId,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        isAdmin: isAdminAuthUser(user),
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const authUser = req.authUser!;
    revokeAccessToken(authUser.token, decodeJwtExpirySeconds(authUser.token) ?? undefined);
    deleteSessionTokensForUser(authUser.userId);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);

    const flags = getSupabaseEnvFlags();
    if (flags.urlConfigured && flags.serviceRoleConfigured) {
      try {
        await getSupabaseAdminClient().auth.admin.signOut(authUser.token);
      } catch {
        // Token is already revoked server-side
      }
    }

    res.json({ ok: true });
  });

  // --- Workspace Persistence Routes (Profile, Projects, Files, Folders, Versions, Settings) ---

  const handleWorkspaceError = (res: express.Response, err: unknown, fallbackMessage: string) => {
    const e = err as Error & { status?: number; code?: string };
    const status = typeof e.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
    const code = e.code || (status >= 500 ? 'WORKSPACE_INTERNAL_ERROR' : 'WORKSPACE_REQUEST_ERROR');
    const message = status >= 500 && code === 'WORKSPACE_INTERNAL_ERROR' ? fallbackMessage : e.message || fallbackMessage;
    res.status(status).json({ error: message, code });
  };

  app.get('/api/profile', requireAuth, async (req, res) => {
    try {
      const data = await workspaceService.getUserProfileAndPreferences(req.authUser!);
      res.json(data);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load user profile.');
    }
  });

  app.patch('/api/profile', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const data = await workspaceService.updateUserProfileAndPreferences(
        req.authUser!,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json(data);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to update user profile.');
    }
  });

  app.get('/api/projects', requireAuth, async (req, res) => {
    try {
      const projects = await workspaceService.listUserProjects(req.authUser!.userId);
      res.json({ projects });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load projects.');
    }
  });

  app.post('/api/projects', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const project = await workspaceService.createProject(
        req.authUser!,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to create project.');
    }
  });

  app.post('/api/projects/import-local', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.importLocalProjects(
        req.authUser!,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to import local workspace projects.');
    }
  });

  app.get('/api/projects/:projectId', requireAuth, async (req, res) => {
    try {
      const project = await workspaceService.getProject(req.params.projectId, req.authUser!.userId);
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load project.');
    }
  });

  app.patch('/api/projects/:projectId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const project = await workspaceService.updateProject(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to update project.');
    }
  });

  app.delete('/api/projects/:projectId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.deleteProject(req.params.projectId, req.authUser!.userId);
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete project.');
    }
  });

  app.post('/api/projects/:projectId/files', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.upsertSingleFile(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to save file.');
    }
  });

  app.put('/api/projects/:projectId/files/batch', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.saveFilesBatch(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to save project files.');
    }
  });

  app.post('/api/projects/:projectId/files/rename', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.renameProjectFile(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to rename file.');
    }
  });

  app.delete('/api/projects/:projectId/files', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const filePath = (req.body as { path?: unknown } | undefined)?.path ?? req.query.path;
      const result = await workspaceService.deleteProjectFile(
        req.params.projectId,
        req.authUser!.userId,
        filePath
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete file.');
    }
  });

  app.post('/api/projects/:projectId/folders', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const folderPath = (req.body as { folderPath?: unknown; path?: unknown } | undefined)?.folderPath ??
        (req.body as { path?: unknown } | undefined)?.path;
      const result = await workspaceService.createProjectFolder(
        req.params.projectId,
        req.authUser!.userId,
        folderPath
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to create folder.');
    }
  });

  app.patch('/api/projects/:projectId/folders/rename', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const project = await workspaceService.renameProjectFolder(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to rename folder.');
    }
  });

  app.delete('/api/projects/:projectId/folders', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const body = (req.body ?? {}) as { folderPath?: unknown; deleteFiles?: unknown };
      const project = await workspaceService.deleteProjectFolder(req.params.projectId, req.authUser!.userId, {
        folderPath: body.folderPath ?? req.query.folderPath,
        deleteFiles: body.deleteFiles ?? (req.query.deleteFiles !== 'false'),
      });
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete folder.');
    }
  });

  app.get('/api/projects/:projectId/versions', requireAuth, async (req, res) => {
    try {
      const versions = await workspaceService.listProjectVersions(req.params.projectId, req.authUser!.userId);
      res.json({ versions });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load version history.');
    }
  });

  app.post('/api/projects/:projectId/versions', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const version = await workspaceService.createProjectVersion(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({ version });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to save version snapshot.');
    }
  });

  app.post('/api/projects/:projectId/versions/:versionId/restore', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.restoreProjectVersion(
        req.params.projectId,
        req.params.versionId,
        req.authUser!.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to restore project version.');
    }
  });

  app.get('/api/projects/:projectId/settings', requireAuth, async (req, res) => {
    try {
      const settings = await workspaceService.getProjectSettings(req.params.projectId, req.authUser!.userId);
      res.json({ settings });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load project settings.');
    }
  });

  app.put('/api/projects/:projectId/settings', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const settings = await workspaceService.updateProjectSettings(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ settings });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to update project settings.');
    }
  });

  app.put('/api/projects/:projectId/messages', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const body = (req.body ?? {}) as { messages?: unknown };
      const messages = await workspaceService.syncProjectMessages(
        req.params.projectId,
        req.authUser!.userId,
        body.messages
      );
      res.json({ messages });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to save AI conversation history.');
    }
  });

  // --- SaaS Billing, Subscriptions, Usage Metering & Payment Routes ---

  app.get('/api/billing/plans', requireAuth, (_req, res) => {
    res.json({
      plans: getAllPlans().filter((p) => p.isActive),
      paymentProviders: getPaymentProvidersStatus(),
    });
  });

  app.get('/api/billing/overview', requireAuth, (req, res) => {
    const wsUser = req.authUser!;
    const overview = getUserBillingOverview(wsUser.userId, wsUser.email);
    res.json({
      ...overview,
      user: {
        userId: wsUser.userId,
        email: wsUser.email,
        displayName: wsUser.displayName,
        role: wsUser.role,
        isAdmin: isAdminAuthUser(wsUser),
      },
    });
  });

  app.post('/api/billing/subscription/downgrade-free', requireAuth, (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    const subscription = downgradeToFreePlan(wsUser.userId, wsUser.email);
    res.json({ ok: true, subscription });
  });

  app.post('/api/billing/subscription/cancel', requireAuth, (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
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

  app.post('/api/billing/subscription/renew', requireAuth, (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    try {
      const subscription = renewUserSubscription(wsUser.userId, wsUser.email);
      res.json({ ok: true, subscription });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });

  app.post('/api/billing/checkout', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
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

  app.post('/api/billing/verify-payment', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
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

  app.get('/api/billing/invoices/:invoiceId', requireAuth, (req, res) => {
    const wsUser = req.authUser!;
    const access = getInvoiceWithAccessCheck(
      req.params.invoiceId,
      wsUser.userId,
      isAdminAuthUser(wsUser)
    );
    if (access.status === 'not_found') {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    if (access.status === 'forbidden') {
      res.status(403).json({ error: 'Forbidden: you do not own this invoice.', code: 'INVOICE_FORBIDDEN' });
      return;
    }
    res.json({ invoice: access.invoice });
  });

  app.post('/api/usage/sync-metrics', requireAuth, (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    const body = req.body as { projectCount?: number; storageMb?: number };
    const usage = syncProjectMetrics({
      userId: wsUser.userId,
      projectCount: body?.projectCount,
      storageMb: body?.storageMb,
    });
    res.json({ ok: true, usage });
  });

  app.post('/api/usage/check-project', requireAuth, (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    const body = req.body as { currentCount?: number };
    try {
      assertCanCreateProject(wsUser.userId, Number(body?.currentCount ?? 0));
      res.json({ ok: true, allowed: true });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({ ok: false, error: e.message, code: e.code });
    }
  });

  app.post('/api/usage/record-deployment', requireAuth, (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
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

  app.use('/api/admin', adminRateLimiter, requireAuth, requireAdmin);

  app.get('/api/admin/overview', (_req, res) => {
    res.json(getAdminAnalyticsOverview());
  });

  app.get('/api/admin/users', (_req, res) => {
    res.json({ users: listUsersForAdmin() });
  });

  app.post('/api/admin/users/:userId/role', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = req.authUser!;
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

  app.post('/api/admin/users/:userId/credits', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = req.authUser!;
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

  app.patch('/api/admin/plans/:planId', (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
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
    const body = req.body as { reason?: string };
    try {
      const payment = await issueRefundForPayment(req.params.paymentId, body?.reason);
      res.json({ ok: true, payment });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}

export async function startServer(options?: { port?: number }) {
  const port = options?.port ?? Number(process.env.PORT || 3000);
  const isProd = isProductionRuntime();
  const app = createApp();
  void syncBillingToPostgresIfConfigured();

  if (!isProd && !isServerlessRuntime()) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!isServerlessRuntime()) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app.listen(port, '0.0.0.0', () => {
    console.log(`ProjectForge AI server listening on port ${port}`);
  });
}

const isDirectExecution =
  !isVercelRuntime() &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('Failed to start ProjectForge AI server:', err);
    process.exit(1);
  });
}

