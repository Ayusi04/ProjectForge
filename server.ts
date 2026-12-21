import 'dotenv/config';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { GoogleGenAI } from '@google/genai';
import path from 'path';
import {
  isProductionRuntime,
  isServerlessRuntime,
  isVercelRuntime,
} from './server/config/runtime.ts';
import {
  CONTEXT_BUDGET_LIMITS,
  DEFAULT_AI_MODEL_ID,
  findModelDefinition,
  getProviderCatalogWithStatus,
  isBlockedSecretFilename,
  normalizeProviderError,
  prepareAICodingRequest,
  sanitizePromptAttachments,
  streamAICodingResponse,
  validateModelAndProvider,
  type AIMode,
  type ChatHistoryTurn,
  type GeminiInteractionsClient,
  type ProjectFileContext,
  type PromptAttachmentInput,
} from './server/aiProviders.ts';
import type {
  CloudFileInput,
  CloudProviderId,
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
  assertSafeFilePath,
  consumeDestructiveChallenge,
  createRateLimiter,
  issueDestructiveChallenge,
  logSecurityEvent,
} from './server/services/securityMiddleware.ts';
import {
  getSupabaseAdminClient,
  getSupabaseEnvFlags,
} from './server/services/supabaseService.ts';
import {
  BILLING_MAINTENANCE_CODE,
  BILLING_MAINTENANCE_MESSAGE,
  BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
  createBillingWriteQuiesceMiddleware,
  isBillingMaintenanceError,
  isBillingWriteQuiesceEnabled,
  sendBillingMaintenanceResponse,
  trackBillingOperation,
  withBillingWriteAdmission,
} from './server/middleware/billingWriteQuiesce.ts';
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
import {
  AiSchemaGenerationParseError,
  applyLiveMigration,
  buildDbSchemaPromptInputChars,
  DB_SCHEMA_AI_MODEL_ID,
  DB_SCHEMA_AI_PROVIDER_ID,
  generateAiDatabaseSchema,
} from './server/services/migrationService.ts';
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
  assertAiPlanAccess,
  assertAndRecordDeployment,
  assertCanCreateProject,
  assertCanUseCloud,
  computeAdaptiveMaxOutputTokens,
  computeAiReserveCredits,
  extendAiCreditReservationForRequest,
  getAiReservationTtlSeconds,
  preserveAiReservationSettlementPendingForRequest,
  recordCloudUsage,
  releaseAiCreditReservationForRequest,
  reserveAiCreditsForRequest,
  resolveRequestIdempotencyKey,
  settleAiUsageForRequest,
  syncProjectMetrics,
} from './server/services/usageService.ts';
import {
  createPlatformOpsService,
  type PlatformOpsService,
} from './server/services/platformOpsService.ts';
import {
  createWorkspaceService,
  type WorkspaceService,
} from './server/services/workspaceService.ts';

export interface CreateAppOptions {
  verifyToken?: TokenVerifier;
  resolveUserRole?: RoleResolver;
  workspaceStore?: WorkspaceService;
  platformOps?: PlatformOpsService;
  aiRateLimit?: { windowMs?: number; maxRequests?: number };
  geminiClientOverride?: GeminiInteractionsClient;
  geminiModelsOverride?: Pick<GoogleGenAI, 'models'>;
  fetchOverride?: typeof fetch;
}

type CloudProvidersModule = typeof import('./server/cloudProviders.ts');
let cloudProvidersModulePromise: Promise<CloudProvidersModule> | null = null;

function loadCloudProviders(): Promise<CloudProvidersModule> {
  if (!cloudProvidersModulePromise) {
    cloudProvidersModulePromise = import('./server/cloudProviders.ts');
  }
  return cloudProvidersModulePromise;
}

function parseAiChangesBlockServer(rawText: string): {
  displayContent: string;
  changedFiles: string[];
  pendingChanges: Record<string, unknown> | null;
} {
  const fenceRegex = /```projectforge-changes\s*\n([\s\S]*?)```/i;
  const match = rawText.match(fenceRegex);
  if (!match) {
    return { displayContent: rawText.trim(), changedFiles: [], pendingChanges: null };
  }
  const displayContent = rawText.replace(fenceRegex, '').trim();
  try {
    const parsed = JSON.parse(match[1].trim()) as {
      mode?: 'create' | 'edit';
      summary?: string;
      operations?: Array<{
        action?: 'upsert' | 'delete';
        path?: string;
        language?: string;
        content?: string;
      }>;
    };
    const operations = (parsed.operations ?? [])
      .filter((op) => {
        if (!op || typeof op.path !== 'string') return false;
        return assertSafeFilePath(op.path);
      })
      .map((op) => ({
        action: op.action === 'delete' ? 'delete' : 'upsert',
        path: op.path!.trim().replace(/\\/g, '/'),
        ...(typeof op.language === 'string' ? { language: op.language } : {}),
        content: typeof op.content === 'string' ? op.content : '',
      }));
    if (operations.length === 0) {
      return { displayContent: displayContent || rawText.trim(), changedFiles: [], pendingChanges: null };
    }
    return {
      displayContent: displayContent || parsed.summary || 'Generated file modifications.',
      changedFiles: operations.map((op) => op.path),
      pendingChanges: {
        mode: parsed.mode === 'create' ? 'create' : 'edit',
        summary: parsed.summary || `${operations.length} file change(s) ready`,
        operations,
        status: 'pending',
      },
    };
  } catch {
    return { displayContent: rawText.trim(), changedFiles: [], pendingChanges: null };
  }
}

const VALID_AI_MODES = new Set<AIMode>(['ask', 'edit', 'scaffold']);
const MAX_AI_FILES_PAYLOAD = 150;
const MAX_AI_FILE_CHARS = 512_000;
const MAX_AI_HISTORY_PAYLOAD = 100;
const MAX_AI_ATTACHMENT_RAW_CHARS = 65_536;
const DEFAULT_AI_RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_AI_RATE_LIMIT_MAX_REQUESTS = 20;

export function createApp(options?: CreateAppOptions): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // Option A hard write-quiesce cutover gate: fail closed on billing mutations before parsing bodies
  const billingWriteQuiesce = createBillingWriteQuiesceMiddleware();
  app.use(billingWriteQuiesce.middleware);

  app.use(cookieParser());
  app.use('/api/billing/webhooks/stripe', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/billing/webhooks/razorpay', express.raw({ type: 'application/json', limit: '2mb' }));
  app.use('/api/database/storage/upload', express.json({ limit: '8mb' }));
  app.use('/api/github/repos', express.json({ limit: '10mb' }));
  app.use('/api/projects', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '2mb' }));

  const workspaceService = options?.workspaceStore ?? createWorkspaceService();
  const platformOps = options?.platformOps ?? createPlatformOpsService();

  const { requireAuth, requireAdmin } = createAuthMiddlewares(options);
  const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
  const adminRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

  const aiRateLimitWindowMs = Math.max(
    1_000,
    options?.aiRateLimit?.windowMs ?? DEFAULT_AI_RATE_LIMIT_WINDOW_MS
  );
  const aiRateLimitMaxRequests = Math.max(
    1,
    options?.aiRateLimit?.maxRequests ?? DEFAULT_AI_RATE_LIMIT_MAX_REQUESTS
  );
  const aiUserRateBuckets = new Map<string, number[]>();

  function checkAiUserRateLimit(req: express.Request, res: express.Response): boolean {
    const userId = req.authUser?.userId;
    if (!userId) return true;

    const now = Date.now();
    const cutoff = now - aiRateLimitWindowMs;

    if (aiUserRateBuckets.size > 5_000) {
      for (const [key, timestamps] of aiUserRateBuckets.entries()) {
        const active = timestamps.filter((t) => t > cutoff);
        if (active.length === 0) {
          aiUserRateBuckets.delete(key);
        } else {
          aiUserRateBuckets.set(key, active);
        }
      }
    }

    const existing = (aiUserRateBuckets.get(userId) ?? []).filter((t) => t > cutoff);
    if (existing.length >= aiRateLimitMaxRequests) {
      const oldestTimestamp = existing[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldestTimestamp + aiRateLimitWindowMs - now) / 1000)
      );
      aiUserRateBuckets.set(userId, existing);
      logSecurityEvent({
        eventType: 'rate_limit_exceeded',
        userEmail: req.authUser?.email ?? null,
        ip: req.ip || req.socket.remoteAddress || '127.0.0.1',
        severity: 'medium',
        details: `AI chat rate limit exceeded (${aiRateLimitMaxRequests} req/${Math.round(aiRateLimitWindowMs / 1000)}s) for user ${userId}`,
      });
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: 'Too many AI requests. Please wait before sending another prompt.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
      });
      return false;
    }

    existing.push(now);
    aiUserRateBuckets.set(userId, existing);
    return true;
  }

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
    const quiesce = billingWriteQuiesce.getState();
    res.json({
      ok: true,
      billingWriteQuiesceGate: quiesce.gateInstalled,
      billingWriteQuiesceActive: quiesce.active,
      inFlightBillingWrites: quiesce.inFlightCount,
      inFlightHttpBillingRequests: quiesce.httpInFlightCount,
      inFlightBillingOperations: quiesce.activeOperationCount,
    });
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
    if (!checkAiUserRateLimit(req, res)) return;

    const rawBody = req.body;
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      res.status(400).json({ error: 'Request body must be a JSON object.', code: 'INVALID_PAYLOAD' });
      return;
    }

    const body = rawBody as {
      projectId?: unknown;
      modelId?: unknown;
      prompt?: unknown;
      mode?: unknown;
      projectName?: unknown;
      framework?: unknown;
      activeFilePath?: unknown;
      files?: unknown;
      history?: unknown;
      attachments?: unknown;
    };

    if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
      res.status(400).json({ error: 'A non-empty prompt is required.', code: 'INVALID_PROMPT' });
      return;
    }
    const promptTrimmed = body.prompt.trim();
    if (promptTrimmed.length > CONTEXT_BUDGET_LIMITS.maxPromptChars) {
      res.status(400).json({
        error: `Prompt exceeds the maximum allowed length of ${CONTEXT_BUDGET_LIMITS.maxPromptChars} characters.`,
        code: 'PROMPT_TOO_LONG',
      });
      return;
    }

    let resolvedMode: AIMode = 'edit';
    if (body.mode !== undefined) {
      if (typeof body.mode !== 'string' || !VALID_AI_MODES.has(body.mode as AIMode)) {
        res.status(400).json({
          error: 'Invalid AI mode. Allowed modes are "ask", "edit", and "scaffold".',
          code: 'INVALID_AI_MODE',
        });
        return;
      }
      resolvedMode = body.mode as AIMode;
    }

    if (body.modelId !== undefined && body.modelId !== null && typeof body.modelId !== 'string') {
      res.status(400).json({ error: 'modelId must be a string when provided.', code: 'UNSUPPORTED_MODEL' });
      return;
    }

    let activeFilePath: string | null = null;
    if (body.activeFilePath !== undefined && body.activeFilePath !== null) {
      if (typeof body.activeFilePath !== 'string') {
        res.status(400).json({ error: 'activeFilePath must be a string.', code: 'INVALID_FILE_PATH' });
        return;
      }
      const rawActivePath = body.activeFilePath;
      if (rawActivePath.length > 0) {
        if (!assertSafeFilePath(rawActivePath)) {
          const safeLogPath = rawActivePath.replace(/[\x00-\x1f\x7f]/g, '?').slice(0, 120);
          logSecurityEvent({
            eventType: 'path_traversal_blocked',
            userEmail: req.authUser?.email ?? null,
            ip: req.ip || req.socket.remoteAddress || '127.0.0.1',
            severity: 'medium',
            details: `Rejected unsafe activeFilePath in /api/ai/chat: ${safeLogPath}`,
          });
          res.status(400).json({ error: 'Invalid activeFilePath.', code: 'INVALID_FILE_PATH' });
          return;
        }
        activeFilePath = rawActivePath.trim().replace(/\\/g, '/');
      }
    }

    let validatedFiles: ProjectFileContext[] = [];
    if (body.files !== undefined) {
      if (!Array.isArray(body.files)) {
        res.status(400).json({ error: 'files must be an array.', code: 'INVALID_PAYLOAD' });
        return;
      }
      if (body.files.length > MAX_AI_FILES_PAYLOAD) {
        res.status(400).json({
          error: `Too many workspace files provided (maximum ${MAX_AI_FILES_PAYLOAD}).`,
          code: 'INVALID_PAYLOAD',
        });
        return;
      }
      validatedFiles = [];
      for (const item of body.files) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          res.status(400).json({ error: 'Each file entry must be an object.', code: 'INVALID_PAYLOAD' });
          return;
        }
        const f = item as { path?: unknown; content?: unknown; language?: unknown };
        if (typeof f.path !== 'string' || typeof f.content !== 'string') {
          res.status(400).json({ error: 'Each file entry must include string path and content.', code: 'INVALID_PAYLOAD' });
          return;
        }
        if (!assertSafeFilePath(f.path)) {
          const safeLogPath = f.path.replace(/[\x00-\x1f\x7f]/g, '?').slice(0, 120);
          logSecurityEvent({
            eventType: 'path_traversal_blocked',
            userEmail: req.authUser?.email ?? null,
            ip: req.ip || req.socket.remoteAddress || '127.0.0.1',
            severity: 'medium',
            details: `Rejected unsafe files[].path in /api/ai/chat: ${safeLogPath}`,
          });
          res.status(400).json({
            error: 'Invalid file path in workspace files payload.',
            code: 'INVALID_FILE_PATH',
          });
          return;
        }
        if (f.content.length > MAX_AI_FILE_CHARS) {
          res.status(400).json({
            error: `File "${f.path.slice(0, 80)}" exceeds maximum size limit.`,
            code: 'INVALID_PAYLOAD',
          });
          return;
        }
        validatedFiles.push({
          path: f.path.trim().replace(/\\/g, '/'),
          content: f.content,
          language: typeof f.language === 'string' && f.language.trim() ? f.language.trim() : 'text',
        });
      }
    }

    let validatedHistory: ChatHistoryTurn[] = [];
    if (body.history !== undefined) {
      if (!Array.isArray(body.history)) {
        res.status(400).json({ error: 'history must be an array.', code: 'INVALID_PAYLOAD' });
        return;
      }
      if (body.history.length > MAX_AI_HISTORY_PAYLOAD) {
        res.status(400).json({
          error: `Too many history turns provided (maximum ${MAX_AI_HISTORY_PAYLOAD}).`,
          code: 'INVALID_PAYLOAD',
        });
        return;
      }
      validatedHistory = [];
      for (const item of body.history) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const turn = item as { role?: unknown; content?: unknown };
        if ((turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string') {
          validatedHistory.push({ role: turn.role, content: turn.content });
        }
      }
    }

    const validatedAttachments: PromptAttachmentInput[] = [];
    const attachmentSizeLabels: Array<string | undefined> = [];
    if (body.attachments !== undefined) {
      if (!Array.isArray(body.attachments)) {
        res.status(400).json({ error: 'attachments must be an array.', code: 'INVALID_ATTACHMENTS' });
        return;
      }
      if (body.attachments.length > CONTEXT_BUDGET_LIMITS.maxAttachments) {
        res.status(400).json({
          error: `At most ${CONTEXT_BUDGET_LIMITS.maxAttachments} attachments are allowed per message.`,
          code: 'TOO_MANY_ATTACHMENTS',
        });
        return;
      }
      for (const item of body.attachments) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          res.status(400).json({ error: 'Each attachment must be an object.', code: 'INVALID_ATTACHMENTS' });
          return;
        }
        const att = item as {
          name?: unknown;
          kind?: unknown;
          mimeType?: unknown;
          content?: unknown;
          sizeLabel?: unknown;
        };
        if (typeof att.name !== 'string' || !att.name.trim() || att.name.length > 200) {
          res.status(400).json({
            error: 'Each attachment must include a valid name (1-200 characters).',
            code: 'INVALID_ATTACHMENTS',
          });
          return;
        }
        if (isBlockedSecretFilename(att.name)) {
          res.status(400).json({
            error: 'Attachment rejected because environment, private key, and secret files cannot be attached.',
            code: 'BLOCKED_SECRET_ATTACHMENT',
          });
          return;
        }
        if (att.content !== undefined && att.content !== null) {
          if (typeof att.content !== 'string') {
            res.status(400).json({
              error: `Attachment "${att.name.slice(0, 60)}" content must be a string.`,
              code: 'INVALID_ATTACHMENTS',
            });
            return;
          }
          if (att.content.length > MAX_AI_ATTACHMENT_RAW_CHARS) {
            res.status(400).json({
              error: `Attachment "${att.name.slice(0, 60)}" exceeds the ${MAX_AI_ATTACHMENT_RAW_CHARS}-character limit.`,
              code: 'ATTACHMENT_TOO_LARGE',
            });
            return;
          }
        }
        validatedAttachments.push({
          name: att.name.trim(),
          kind:
            att.kind === 'image' ||
            att.kind === 'schema' ||
            att.kind === 'spec' ||
            att.kind === 'code' ||
            att.kind === 'text'
              ? att.kind
              : undefined,
          mimeType: typeof att.mimeType === 'string' ? att.mimeType.slice(0, 120) : undefined,
          content: typeof att.content === 'string' ? att.content : undefined,
        });
        attachmentSizeLabels.push(
          typeof att.sizeLabel === 'string' ? att.sizeLabel.slice(0, 40) : undefined
        );
      }
    }

    const wsUser = req.authUser!;
    let verifiedProjectId: string | null = null;
    let serverCustomSystemPrompt: string | null = null;
    let serverDefaultModelId: string | null = null;

    if (body.projectId !== undefined && body.projectId !== null && typeof body.projectId !== 'string') {
      res.status(400).json({ error: 'projectId must be a string when provided.', code: 'INVALID_PROJECT_ID' });
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    await trackBillingOperation('ai_chat_request', async () => {
    if (typeof body.projectId === 'string' && body.projectId.trim()) {
      try {
        const owned = await platformOps.verifyAiChatProjectAccess(body.projectId.trim(), wsUser.userId);
        verifiedProjectId = owned.id;
      } catch (err) {
        const e = err as Error & { status?: number; code?: string };
        res.status(e.status || 403).json({
          error: e.message || 'Forbidden project access.',
          code: e.code || 'PROJECT_FORBIDDEN',
        });
        return;
      }

      try {
        const projectSettings = await platformOps.getAiProjectSettings(verifiedProjectId, wsUser.userId);
        serverCustomSystemPrompt = projectSettings.customSystemPrompt;
        serverDefaultModelId = projectSettings.defaultModelId;
      } catch {
        // Non-fatal: continue with default system instructions if settings row cannot be fetched
      }
    }

    const requestedModelId = typeof body.modelId === 'string' ? body.modelId.trim() : '';
    const candidateModelId =
      requestedModelId ||
      (serverDefaultModelId && findModelDefinition(serverDefaultModelId) ? serverDefaultModelId : '') ||
      DEFAULT_AI_MODEL_ID;

    const modelDef = findModelDefinition(candidateModelId);
    if (!modelDef) {
      res.status(400).json({
        error: `Unsupported AI model "${candidateModelId}".`,
        code: 'UNSUPPORTED_MODEL',
      });
      return;
    }

    const idempotency = resolveRequestIdempotencyKey(
      wsUser.userId,
      req.headers['idempotency-key']
    );
    if (!idempotency.ok) {
      res.status(400).json({
        error: idempotency.message,
        code: idempotency.code,
      });
      return;
    }

    try {
      await assertAiPlanAccess(wsUser.userId, modelDef.id, modelDef.provider);
    } catch (limitErr) {
      const e = limitErr as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({
        error: e.message,
        code: e.code || 'USAGE_LIMIT_EXCEEDED',
      });
      return;
    }

    try {
      validateModelAndProvider(modelDef.id);
    } catch (configErr) {
      const normalized = normalizeProviderError(configErr, modelDef.provider);
      res.status(normalized.status || 503).json({
        error: normalized.message,
        code: normalized.code,
        provider: normalized.provider,
        envVar: normalized.envVar,
      });
      return;
    }

    const projectName =
      typeof body.projectName === 'string' && body.projectName.trim()
        ? body.projectName.trim().slice(0, 120)
        : 'Workspace Project';
    const framework =
      typeof body.framework === 'string' && body.framework.trim()
        ? body.framework.trim().slice(0, 80)
        : 'React + Vite';

    const preparedRequest = prepareAICodingRequest({
      modelId: modelDef.id,
      prompt: promptTrimmed,
      mode: resolvedMode,
      projectName,
      framework,
      files: validatedFiles,
      history: validatedHistory,
      activeFilePath,
      attachments: validatedAttachments,
      customSystemPrompt: serverCustomSystemPrompt,
    });
    const estimatedInputChars = preparedRequest.inputChars;
    const reserveAmount = computeAiReserveCredits(estimatedInputChars);
    const reservationTtlSeconds = getAiReservationTtlSeconds();

    let reservation;
    try {
      reservation = await reserveAiCreditsForRequest({
        userId: wsUser.userId,
        requestId: idempotency.requestId,
        endpoint: 'ai_chat',
        modelId: modelDef.id,
        providerId: modelDef.provider,
        reserveAmount,
        ttlSeconds: reservationTtlSeconds,
      });
    } catch (reserveErr) {
      if (isBillingMaintenanceError(reserveErr)) {
        sendBillingMaintenanceResponse(res);
        return;
      }
      const e = reserveErr as Error & { status?: number; code?: string };
      const mappedCode =
        e.code === 'INSUFFICIENT_CREDITS' ? 'USAGE_LIMIT_EXCEEDED' : e.code || 'RESERVATION_FAILED';
      res.status(e.status || 500).json({
        error: e.message,
        code: mappedCode,
        ...(e.code === 'INSUFFICIENT_CREDITS' ? { reason: 'INSUFFICIENT_CREDITS' } : {}),
      });
      return;
    }

    if (reservation.idempotent) {
      if (reservation.status === 'reserved') {
        res.setHeader('Retry-After', '2');
        res.status(409).json({
          ok: false,
          code: 'REQUEST_IN_PROGRESS',
          requestId: idempotency.requestId,
          status: 'reserved',
          retryAfterSeconds: 2,
        });
        return;
      }
      if (reservation.status === 'settlement_pending') {
        const storedInputTokens = reservation.inputTokens ?? 0;
        const storedOutputTokens = reservation.outputTokens ?? 0;
        const storedTotalTokens = reservation.totalTokens ?? 0;
        if (storedTotalTokens >= 1) {
          try {
            const recovered = await settleAiUsageForRequest({
              userId: wsUser.userId,
              requestId: idempotency.requestId,
              periodKey: reservation.periodKey ?? null,
              modelId: reservation.modelId ?? modelDef.id,
              providerId: reservation.providerId ?? modelDef.provider,
              inputChars: estimatedInputChars,
              outputChars: storedOutputTokens * 4,
              actualInputTokens: storedInputTokens,
              actualOutputTokens: storedOutputTokens,
              actualTotalTokens: storedTotalTokens,
              usageSource: reservation.usageSource ?? 'estimated',
              preserveExactTokenCounts: true,
            });
            res.status(200).json({
              ok: true,
              idempotent: true,
              recovered: true,
              requestId: idempotency.requestId,
              status: 'settled',
              usage: {
                inputTokens: recovered.inputTokens,
                outputTokens: recovered.outputTokens,
                totalTokens: recovered.estimatedTokens,
                creditsUsed: recovered.creditsDeducted,
                unbilledShortfall: recovered.unbilledShortfall,
                source: recovered.usageSource,
              },
            });
            return;
          } catch (recoveryErr) {
            await preserveAiReservationSettlementPendingForRequest({
              userId: wsUser.userId,
              requestId: idempotency.requestId,
              periodKey: reservation.periodKey ?? null,
              modelId: reservation.modelId ?? modelDef.id,
              providerId: reservation.providerId ?? modelDef.provider,
              inputChars: estimatedInputChars,
              outputChars: storedOutputTokens * 4,
              actualInputTokens: storedInputTokens,
              actualOutputTokens: storedOutputTokens,
              actualTotalTokens: storedTotalTokens,
              usageSource: reservation.usageSource ?? 'estimated',
              preserveExactTokenCounts: true,
              error: recoveryErr,
            });
          }
        }
        res.setHeader('Retry-After', '2');
        res.status(503).json({
          ok: false,
          code: 'BILLING_SETTLEMENT_PENDING',
          error:
            'Previous generation is awaiting credit settlement reconciliation. Please retry shortly.',
          requestId: idempotency.requestId,
          status: 'settlement_pending',
          retryAfterSeconds: 2,
          retryable: true,
        });
        return;
      }
      if (reservation.status === 'settled') {
        res.status(200).json({
          ok: true,
          idempotent: true,
          requestId: idempotency.requestId,
          status: 'settled',
          usage: {
            inputTokens: reservation.inputTokens ?? 0,
            outputTokens: reservation.outputTokens ?? 0,
            totalTokens: reservation.totalTokens ?? 0,
            creditsUsed: reservation.creditsDeducted ?? 0,
            unbilledShortfall: reservation.unbilledShortfall ?? 0,
            source: reservation.usageSource ?? 'estimated',
          },
        });
        return;
      }
      res.status(409).json({
        ok: false,
        code:
          reservation.status === 'released' ? 'REQUEST_PREVIOUSLY_RELEASED' : 'REQUEST_EXPIRED',
        requestId: idempotency.requestId,
        status: reservation.status,
        retryWithNewKey: true,
      });
      return;
    }

    if (abortController.signal.aborted) {
      await releaseAiCreditReservationForRequest({
        userId: wsUser.userId,
        requestId: idempotency.requestId,
        reason: 'client_disconnected_before_stream',
      }).catch(() => {});
      return;
    }

    const maxOutputTokens = computeAdaptiveMaxOutputTokens(
      reservation.balanceBeforeReserve ?? 20,
      estimatedInputChars
    );

    const sanitizedAttachmentMeta = sanitizePromptAttachments(validatedAttachments).map((item, idx) => ({
      name: item.name,
      kind: item.kind,
      sizeLabel:
        attachmentSizeLabels[idx] ||
        (item.content !== null ? `${item.content.length} chars` : undefined),
      truncated: item.truncated,
      omittedReason: item.omittedReason,
    }));

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const heartbeatIntervalMs = Math.max(30, Math.floor(reservationTtlSeconds / 3)) * 1000;
    let heartbeatActive = true;
    const inFlightHeartbeats = new Set<Promise<unknown>>();
    const heartbeatTimer = setInterval(() => {
      if (!heartbeatActive) return;
      const hb = extendAiCreditReservationForRequest({
        userId: wsUser.userId,
        requestId: idempotency.requestId,
        ttlSeconds: reservationTtlSeconds,
      })
        .then((ext) => {
          if (!ext.ok || ext.status !== 'reserved') {
            heartbeatActive = false;
            clearInterval(heartbeatTimer);
          }
        })
        .catch(() => {
          // Transient heartbeat failure; final settle/release reconciles reservation state
        })
        .finally(() => {
          inFlightHeartbeats.delete(hb);
        });
      inFlightHeartbeats.add(hb);
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();

    let outputChars = 0;
    let rawOutput = '';
    let usageRecorded = false;
    let settlementAttempted = false;
    let settlementCompleted = false;
    let settlementPending = false;
    let reservationClosed = false;

    try {
      const streamResult = await streamAICodingResponse({
        modelId: modelDef.id,
        prompt: promptTrimmed,
        mode: resolvedMode,
        projectName,
        framework,
        activeFilePath,
        customSystemPrompt: serverCustomSystemPrompt,
        attachments: validatedAttachments,
        files: validatedFiles,
        history: validatedHistory,
        maxOutputTokens,
        signal: abortController.signal,
        geminiClientOverride: options?.geminiClientOverride,
        fetchOverride: options?.fetchOverride,
        onTextChunk: (delta) => {
          outputChars += delta.length;
          rawOutput += delta;
          sendEvent('chunk', { delta });
        },
      });

      const settledInputChars = streamResult.inputChars || estimatedInputChars;
      const wasAborted = streamResult.aborted || abortController.signal.aborted;
      const hasGeneratedOutput = outputChars > 0 || streamResult.usage.outputTokens > 0;
      let creditsUsed = 0;
      let unbilledShortfall = 0;
      let recordedInputTokens = streamResult.usage.inputTokens;
      let recordedOutputTokens = streamResult.usage.outputTokens;
      let recordedTotalTokens = streamResult.usage.totalTokens;
      let usageSource: 'provider' | 'estimated' = streamResult.usage.source;

      if (hasGeneratedOutput && !usageRecorded) {
        usageRecorded = true;
        settlementAttempted = true;
        const actualInputTokens =
          streamResult.usage.source === 'provider'
            ? streamResult.usage.inputTokens
            : streamResult.providerInputTokens;
        const actualOutputTokens =
          streamResult.usage.source === 'provider' ? streamResult.usage.outputTokens : undefined;
        const actualTotalTokens =
          streamResult.usage.source === 'provider' ? streamResult.usage.totalTokens : undefined;

        try {
          const usage = await settleAiUsageForRequest({
            userId: wsUser.userId,
            requestId: idempotency.requestId,
            periodKey: reservation.periodKey ?? null,
            modelId: modelDef.id,
            providerId: modelDef.provider,
            inputChars: settledInputChars,
            outputChars,
            actualInputTokens,
            actualOutputTokens,
            actualTotalTokens,
            usageSource: streamResult.usage.source,
          });
          settlementCompleted = true;
          reservationClosed = true;
          creditsUsed = usage.creditsDeducted;
          unbilledShortfall = usage.unbilledShortfall;
          recordedInputTokens = usage.inputTokens;
          recordedOutputTokens = usage.outputTokens;
          recordedTotalTokens = usage.estimatedTokens;
          usageSource = usage.usageSource;
        } catch (settleErr) {
          const recovery = await preserveAiReservationSettlementPendingForRequest({
            userId: wsUser.userId,
            requestId: idempotency.requestId,
            periodKey: reservation.periodKey ?? null,
            modelId: modelDef.id,
            providerId: modelDef.provider,
            inputChars: settledInputChars,
            outputChars,
            actualInputTokens,
            actualOutputTokens,
            actualTotalTokens,
            usageSource: streamResult.usage.source,
            error: settleErr,
          });
          settlementPending = true;

          let persistedIds: { userMessageId?: string; assistantMessageId?: string } = {};
          if (verifiedProjectId && (!wasAborted || hasGeneratedOutput)) {
            const shouldParseChanges = resolvedMode !== 'ask' && !wasAborted;
            const parsedChanges = shouldParseChanges
              ? parseAiChangesBlockServer(rawOutput)
              : {
                  displayContent: rawOutput.trim(),
                  changedFiles: [] as string[],
                  pendingChanges: null,
                };
            try {
              const savedTurn = await platformOps.recordAiChatTurn({
                projectId: verifiedProjectId,
                userId: wsUser.userId,
                prompt: promptTrimmed,
                providerId: modelDef.provider,
                modelId: modelDef.id,
                responseContent: parsedChanges.displayContent || rawOutput.trim(),
                changedFiles: parsedChanges.changedFiles,
                pendingChanges: parsedChanges.pendingChanges,
                attachments: sanitizedAttachmentMeta,
                tokensInput: recovery.inputTokens,
                tokensOutput: recovery.outputTokens,
                creditsUsed: 0,
                aborted: wasAborted,
                errorMessage:
                  'AI generation completed, but credit settlement is pending reconciliation.',
                errorCode: 'BILLING_SETTLEMENT_PENDING',
              });
              persistedIds = {
                userMessageId: savedTurn.userMessage.id,
                assistantMessageId: savedTurn.assistantMessage.id,
              };
            } catch {
              // Non-fatal
            }
          }

          sendEvent('error', {
            ok: false,
            code: 'BILLING_SETTLEMENT_PENDING',
            message:
              'Response generated, but credit settlement failed and is queued for reconciliation.',
            requestId: idempotency.requestId,
            status: recovery.status,
            settlementPending: true,
            retryable: true,
            usage: {
              inputTokens: recovery.inputTokens,
              outputTokens: recovery.outputTokens,
              totalTokens: recovery.totalTokens,
              creditsUsed: 0,
              unbilledShortfall: 0,
              source: recovery.usageSource,
            },
            ...persistedIds,
          });
          if (!res.writableEnded && !res.destroyed) {
            res.end();
          }
          return;
        }
      } else if (!hasGeneratedOutput && !reservationClosed && !settlementAttempted) {
        reservationClosed = true;
        await releaseAiCreditReservationForRequest({
          userId: wsUser.userId,
          requestId: idempotency.requestId,
          reason: wasAborted ? 'aborted_zero_output' : 'zero_output',
        });
      }

      let persistedIds: { userMessageId?: string; assistantMessageId?: string } = {};
      if (verifiedProjectId && (!wasAborted || hasGeneratedOutput)) {
        const shouldParseChanges = resolvedMode !== 'ask' && !wasAborted;
        const parsedChanges = shouldParseChanges
          ? parseAiChangesBlockServer(rawOutput)
          : { displayContent: rawOutput.trim(), changedFiles: [] as string[], pendingChanges: null };

        try {
          const savedTurn = await platformOps.recordAiChatTurn({
            projectId: verifiedProjectId,
            userId: wsUser.userId,
            prompt: promptTrimmed,
            providerId: modelDef.provider,
            modelId: modelDef.id,
            responseContent: parsedChanges.displayContent || rawOutput.trim(),
            changedFiles: parsedChanges.changedFiles,
            pendingChanges: parsedChanges.pendingChanges,
            attachments: sanitizedAttachmentMeta,
            tokensInput: recordedInputTokens,
            tokensOutput: recordedOutputTokens,
            creditsUsed,
            aborted: wasAborted,
          });
          persistedIds = {
            userMessageId: savedTurn.userMessage.id,
            assistantMessageId: savedTurn.assistantMessage.id,
          };
        } catch {
          // Non-fatal if Supabase persistence is unavailable while streaming succeeded
        }
      }

      sendEvent('done', {
        ok: true,
        aborted: wasAborted,
        mode: resolvedMode,
        provider: modelDef.provider,
        modelId: modelDef.id,
        usage: {
          inputTokens: recordedInputTokens,
          outputTokens: recordedOutputTokens,
          totalTokens: recordedTotalTokens,
          creditsUsed,
          unbilledShortfall,
          source: usageSource,
        },
        ...persistedIds,
      });
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    } catch (err) {
      const normalized = normalizeProviderError(err, modelDef.provider);
      let creditsUsed = 0;
      let recordedInputTokens = Math.max(1, Math.ceil(estimatedInputChars / 4));
      let recordedOutputTokens = Math.ceil(outputChars / 4);

      if (outputChars > 0 && !usageRecorded) {
        usageRecorded = true;
        settlementAttempted = true;
        try {
          const usage = await settleAiUsageForRequest({
            userId: wsUser.userId,
            requestId: idempotency.requestId,
            periodKey: reservation.periodKey ?? null,
            modelId: modelDef.id,
            providerId: modelDef.provider,
            inputChars: estimatedInputChars,
            outputChars,
            usageSource: 'estimated',
          });
          settlementCompleted = true;
          reservationClosed = true;
          creditsUsed = usage.creditsDeducted;
          recordedInputTokens = usage.inputTokens;
          recordedOutputTokens = usage.outputTokens;
        } catch (settleErr) {
          const recovery = await preserveAiReservationSettlementPendingForRequest({
            userId: wsUser.userId,
            requestId: idempotency.requestId,
            periodKey: reservation.periodKey ?? null,
            modelId: modelDef.id,
            providerId: modelDef.provider,
            inputChars: estimatedInputChars,
            outputChars,
            usageSource: 'estimated',
            error: settleErr,
          });
          settlementPending = true;
          recordedInputTokens = recovery.inputTokens;
          recordedOutputTokens = recovery.outputTokens;
        }
      } else if (!usageRecorded && !reservationClosed && !settlementAttempted) {
        reservationClosed = true;
        try {
          await releaseAiCreditReservationForRequest({
            userId: wsUser.userId,
            requestId: idempotency.requestId,
            reason: abortController.signal.aborted ? 'aborted_error' : 'provider_error',
          });
        } catch (releaseErr) {
          console.error('[ProjectForge][Billing] Failed to release AI credit reservation after error', {
            userId: wsUser.userId,
            requestId: idempotency.requestId,
            error: releaseErr instanceof Error ? releaseErr.message : String(releaseErr),
          });
        }
      }

      let persistedIds: { userMessageId?: string; assistantMessageId?: string } = {};
      if (verifiedProjectId && !abortController.signal.aborted) {
        try {
          const savedTurn = await platformOps.recordAiChatTurn({
            projectId: verifiedProjectId,
            userId: wsUser.userId,
            prompt: promptTrimmed,
            providerId: modelDef.provider,
            modelId: modelDef.id,
            responseContent: rawOutput.trim(),
            attachments: sanitizedAttachmentMeta,
            tokensInput: recordedInputTokens,
            tokensOutput: recordedOutputTokens,
            creditsUsed,
            errorMessage: normalized.message,
            errorCode: settlementPending ? 'BILLING_SETTLEMENT_PENDING' : normalized.code,
          });
          persistedIds = {
            userMessageId: savedTurn.userMessage.id,
            assistantMessageId: savedTurn.assistantMessage.id,
          };
        } catch {
          // Non-fatal
        }
      }
      if (!abortController.signal.aborted) {
        if (isBillingMaintenanceError(err)) {
          sendEvent('error', {
            ok: false,
            message: BILLING_MAINTENANCE_MESSAGE,
            code: BILLING_MAINTENANCE_CODE,
            retryAfterSeconds: BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
            retryable: true,
          });
        } else {
          sendEvent('error', {
            message: normalized.message,
            code: normalized.code,
            provider: normalized.provider,
            envVar: normalized.envVar,
            retryable: normalized.retryable,
            ...(settlementPending
              ? {
                  settlementPending: true,
                  settlementCode: 'BILLING_SETTLEMENT_PENDING',
                  requestId: idempotency.requestId,
                }
              : {}),
            ...persistedIds,
          });
        }
      }
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    } finally {
      heartbeatActive = false;
      clearInterval(heartbeatTimer);
      if (inFlightHeartbeats.size > 0) {
        await Promise.allSettled(Array.from(inFlightHeartbeats));
      }
      if (!reservationClosed && !settlementAttempted && !settlementCompleted) {
        reservationClosed = true;
        await releaseAiCreditReservationForRequest({
          userId: wsUser.userId,
          requestId: idempotency.requestId,
          reason: 'unexpected_exit',
        }).catch(() => {});
      }
    }
    });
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

  app.get('/api/cloud/providers', requireAuth, async (_req, res) => {
    const { getCloudProvidersStatus } = await loadCloudProviders();
    const providers = getCloudProvidersStatus();
    res.json({
      configured: providers.some((p) => p.configured),
      providers,
    });
  });

  app.get('/api/cloud/workspaces/:projectId', requireAuth, async (req, res) => {
    try {
      const { getWorkspaceSnapshot } = await loadCloudProviders();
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
      const workspace = await withBillingWriteAdmission('cloud_workspace_start', async () => {
        await assertCanUseCloud(wsUser.userId);
        const { startCloudWorkspace } = await loadCloudProviders();
        const started = await startCloudWorkspace({
          projectId: body.projectId!,
          ownerUserId: wsUser.userId,
          projectName: body.projectName || 'Workspace',
          framework: body.framework || 'React + Vite',
          providerId: body.providerId === 'daytona' ? 'daytona' : 'e2b',
          files: body.files!,
        });
        await recordCloudUsage(wsUser.userId, 1);
        return started;
      });
      res.json({ workspace });
    } catch (err) {
      if (isBillingMaintenanceError(err)) {
        sendBillingMaintenanceResponse(res);
        return;
      }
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
      const { stopCloudWorkspace } = await loadCloudProviders();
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
      const { syncCloudWorkspaceFiles } = await loadCloudProviders();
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
    const { getWorkspaceSnapshot, runCloudCommandStream } = await loadCloudProviders();
    try {
      getWorkspaceSnapshot(req.params.projectId, wsUser.userId);
      await assertCanUseCloud(wsUser.userId);
    } catch (limitErr) {
      if (isBillingMaintenanceError(limitErr)) {
        sendBillingMaintenanceResponse(res);
        return;
      }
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
    await trackBillingOperation('cloud_workspace_exec', async () => {
      try {
        const result = await runCloudCommandStream({
          projectId: req.params.projectId,
          ownerUserId: wsUser.userId,
          command: body.command!.trim(),
          background: Boolean(body.background),
          onLog: (stream, line) => {
            sendEvent('log', { stream, line });
          },
        });
        const elapsedMinutes = Math.max(0.1, (Date.now() - startedAt) / 60000);
        await recordCloudUsage(wsUser.userId, elapsedMinutes);
        sendEvent('done', { exitCode: result.exitCode });
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      } catch (err) {
        if (isBillingMaintenanceError(err)) {
          sendEvent('error', {
            ok: false,
            message: BILLING_MAINTENANCE_MESSAGE,
            code: BILLING_MAINTENANCE_CODE,
            retryAfterSeconds: BILLING_MAINTENANCE_RETRY_AFTER_SECONDS,
          });
        } else {
          const errObj = err as Error & { code?: string; envVar?: string };
          sendEvent('error', {
            message: errObj.message || 'Command execution failed.',
            code: errObj.code || 'EXEC_ERROR',
            envVar: errObj.envVar,
          });
        }
        if (!res.writableEnded && !res.destroyed) {
          res.end();
        }
      }
    });
  });

  app.post('/api/cloud/workspaces/:projectId/dev-server', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { framework?: string };
    const wsUser = req.authUser!;
    const { getWorkspaceSnapshot, startCloudDevServer } = await loadCloudProviders();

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

  app.post('/api/database/destructive-challenge', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body as { action?: string; target?: string };
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const target = typeof body?.target === 'string' ? body.target.trim() : '';
    if (!action || !target) {
      res.status(400).json({ error: 'Both action and target are required to issue confirmation.' });
      return;
    }
    try {
      const challenge = await issueDestructiveChallenge({
        userId: req.authUser!.userId,
        action,
        target,
      });
      res.json({ ok: true, ...challenge });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'CHALLENGE_ERROR' });
    }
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
    const challenge = await consumeDestructiveChallenge({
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
    const challenge = await consumeDestructiveChallenge({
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
      const challenge = await consumeDestructiveChallenge({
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
    const adminUser = req.authUser!;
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
    const validatedPrompt = body.prompt;

    const idempotency = resolveRequestIdempotencyKey(
      adminUser.userId,
      req.headers['idempotency-key']
    );
    if (!idempotency.ok) {
      res.status(400).json({
        ok: false,
        error: idempotency.message,
        code: idempotency.code,
      });
      return;
    }

    if (!options?.geminiModelsOverride && !process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        ok: false,
        error: 'Gemini API key (GEMINI_API_KEY) is not configured on the server.',
        code: 'MISSING_API_KEY',
        envVar: 'GEMINI_API_KEY',
      });
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    await trackBillingOperation('db_ai_generate_request', async () => {
    try {
      await assertAiPlanAccess(adminUser.userId, DB_SCHEMA_AI_MODEL_ID, DB_SCHEMA_AI_PROVIDER_ID);
    } catch (limitErr) {
      const e = limitErr as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({
        ok: false,
        error: e.message,
        code: e.code || 'USAGE_LIMIT_EXCEEDED',
      });
      return;
    }

    const targetSchema = body.targetSchema || 'public';
    const scopeName = body.scopeName || 'Workspace Database';
    const existingTables = Array.isArray(body.existingTables) ? body.existingTables : [];
    const estimatedInputChars = buildDbSchemaPromptInputChars({
      prompt: validatedPrompt,
      targetSchema,
      scopeName,
      existingTables,
    });
    const reserveAmount = computeAiReserveCredits(estimatedInputChars);
    const reservationTtlSeconds = getAiReservationTtlSeconds();

    let reservation;
    try {
      reservation = await reserveAiCreditsForRequest({
        userId: adminUser.userId,
        requestId: idempotency.requestId,
        endpoint: 'db_ai_generate',
        modelId: DB_SCHEMA_AI_MODEL_ID,
        providerId: DB_SCHEMA_AI_PROVIDER_ID,
        reserveAmount,
        ttlSeconds: reservationTtlSeconds,
      });
    } catch (reserveErr) {
      if (isBillingMaintenanceError(reserveErr)) {
        sendBillingMaintenanceResponse(res);
        return;
      }
      const e = reserveErr as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || 'RESERVATION_FAILED',
      });
      return;
    }

    if (reservation.idempotent) {
      if (reservation.status === 'reserved') {
        res.setHeader('Retry-After', '2');
        res.status(409).json({
          ok: false,
          code: 'REQUEST_IN_PROGRESS',
          requestId: idempotency.requestId,
          status: 'reserved',
          retryAfterSeconds: 2,
        });
        return;
      }
      if (reservation.status === 'settlement_pending') {
        const storedInputTokens = reservation.inputTokens ?? 0;
        const storedOutputTokens = reservation.outputTokens ?? 0;
        const storedTotalTokens = reservation.totalTokens ?? 0;
        if (storedTotalTokens >= 1) {
          try {
            const recovered = await settleAiUsageForRequest({
              userId: adminUser.userId,
              requestId: idempotency.requestId,
              periodKey: reservation.periodKey ?? null,
              modelId: reservation.modelId ?? DB_SCHEMA_AI_MODEL_ID,
              providerId: reservation.providerId ?? DB_SCHEMA_AI_PROVIDER_ID,
              inputChars: estimatedInputChars,
              outputChars: storedOutputTokens * 4,
              actualInputTokens: storedInputTokens,
              actualOutputTokens: storedOutputTokens,
              actualTotalTokens: storedTotalTokens,
              usageSource: reservation.usageSource ?? 'estimated',
              preserveExactTokenCounts: true,
            });
            res.status(200).json({
              ok: true,
              idempotent: true,
              recovered: true,
              requestId: idempotency.requestId,
              status: 'settled',
              usage: {
                inputTokens: recovered.inputTokens,
                outputTokens: recovered.outputTokens,
                totalTokens: recovered.estimatedTokens,
                creditsUsed: recovered.creditsDeducted,
                unbilledShortfall: recovered.unbilledShortfall,
                source: recovered.usageSource,
              },
            });
            return;
          } catch (recoveryErr) {
            await preserveAiReservationSettlementPendingForRequest({
              userId: adminUser.userId,
              requestId: idempotency.requestId,
              periodKey: reservation.periodKey ?? null,
              modelId: reservation.modelId ?? DB_SCHEMA_AI_MODEL_ID,
              providerId: reservation.providerId ?? DB_SCHEMA_AI_PROVIDER_ID,
              inputChars: estimatedInputChars,
              outputChars: storedOutputTokens * 4,
              actualInputTokens: storedInputTokens,
              actualOutputTokens: storedOutputTokens,
              actualTotalTokens: storedTotalTokens,
              usageSource: reservation.usageSource ?? 'estimated',
              preserveExactTokenCounts: true,
              error: recoveryErr,
            });
          }
        }
        res.setHeader('Retry-After', '2');
        res.status(503).json({
          ok: false,
          code: 'BILLING_SETTLEMENT_PENDING',
          error:
            'Previous schema generation is awaiting credit settlement reconciliation. Please retry shortly.',
          requestId: idempotency.requestId,
          status: 'settlement_pending',
          retryAfterSeconds: 2,
          retryable: true,
        });
        return;
      }
      if (reservation.status === 'settled') {
        res.status(200).json({
          ok: true,
          idempotent: true,
          requestId: idempotency.requestId,
          status: 'settled',
          usage: {
            inputTokens: reservation.inputTokens ?? 0,
            outputTokens: reservation.outputTokens ?? 0,
            totalTokens: reservation.totalTokens ?? 0,
            creditsUsed: reservation.creditsDeducted ?? 0,
            unbilledShortfall: reservation.unbilledShortfall ?? 0,
            source: reservation.usageSource ?? 'estimated',
          },
        });
        return;
      }
      res.status(409).json({
        ok: false,
        code:
          reservation.status === 'released' ? 'REQUEST_PREVIOUSLY_RELEASED' : 'REQUEST_EXPIRED',
        requestId: idempotency.requestId,
        status: reservation.status,
        retryWithNewKey: true,
      });
      return;
    }

    if (abortController.signal.aborted) {
      await releaseAiCreditReservationForRequest({
        userId: adminUser.userId,
        requestId: idempotency.requestId,
        reason: 'client_disconnected_before_generate',
      }).catch(() => {});
      return;
    }

    const maxOutputTokens = computeAdaptiveMaxOutputTokens(
      reservation.balanceBeforeReserve ?? 20,
      estimatedInputChars
    );

    const heartbeatIntervalMs = Math.max(30, Math.floor(reservationTtlSeconds / 3)) * 1000;
    let heartbeatActive = true;
    const inFlightHeartbeats = new Set<Promise<unknown>>();
    const heartbeatTimer = setInterval(() => {
      if (!heartbeatActive) return;
      const hb = extendAiCreditReservationForRequest({
        userId: adminUser.userId,
        requestId: idempotency.requestId,
        ttlSeconds: reservationTtlSeconds,
      })
        .then((ext) => {
          if (!ext.ok || ext.status !== 'reserved') {
            heartbeatActive = false;
            clearInterval(heartbeatTimer);
          }
        })
        .catch(() => {
          // Transient heartbeat failure; final settle/release reconciles state
        })
        .finally(() => {
          inFlightHeartbeats.delete(hb);
        });
      inFlightHeartbeats.add(hb);
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();

    let settlementAttempted = false;
    let settlementCompleted = false;
    let reservationClosed = false;

    const settleOrPreserveDbUsage = async (usageMeta: {
      inputChars: number;
      outputChars: number;
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      source: 'provider' | 'estimated';
    }) => {
      settlementAttempted = true;
      try {
        const settled = await settleAiUsageForRequest({
          userId: adminUser.userId,
          requestId: idempotency.requestId,
          periodKey: reservation.periodKey ?? null,
          modelId: DB_SCHEMA_AI_MODEL_ID,
          providerId: DB_SCHEMA_AI_PROVIDER_ID,
          inputChars: usageMeta.inputChars,
          outputChars: usageMeta.outputChars,
          actualInputTokens: usageMeta.source === 'provider' ? usageMeta.inputTokens : undefined,
          actualOutputTokens: usageMeta.source === 'provider' ? usageMeta.outputTokens : undefined,
          actualTotalTokens: usageMeta.source === 'provider' ? usageMeta.totalTokens : undefined,
          usageSource: usageMeta.source,
        });
        settlementCompleted = true;
        reservationClosed = true;
        return { settled: true as const, data: settled };
      } catch (settleErr) {
        const recovery = await preserveAiReservationSettlementPendingForRequest({
          userId: adminUser.userId,
          requestId: idempotency.requestId,
          periodKey: reservation.periodKey ?? null,
          modelId: DB_SCHEMA_AI_MODEL_ID,
          providerId: DB_SCHEMA_AI_PROVIDER_ID,
          inputChars: usageMeta.inputChars,
          outputChars: usageMeta.outputChars,
          actualInputTokens: usageMeta.source === 'provider' ? usageMeta.inputTokens : undefined,
          actualOutputTokens: usageMeta.source === 'provider' ? usageMeta.outputTokens : undefined,
          actualTotalTokens: usageMeta.source === 'provider' ? usageMeta.totalTokens : undefined,
          usageSource: usageMeta.source,
          error: settleErr,
        });
        return { settled: false as const, recovery };
      }
    };

    try {
      const result = await generateAiDatabaseSchema({
        prompt: validatedPrompt,
        targetSchema,
        scopeName,
        existingTables,
        maxOutputTokens,
        signal: abortController.signal,
        geminiModelsOverride: options?.geminiModelsOverride,
      });

      const hasOutput =
        result.usage.outputChars > 0 ||
        result.usage.outputTokens > 0 ||
        result.sqlMigration.trim().length > 0;

      if (hasOutput) {
        const settleOutcome = await settleOrPreserveDbUsage(result.usage);
        if (!settleOutcome.settled) {
          if (!res.writableEnded && !res.destroyed) {
            res.status(503).json({
              ok: false,
              code: 'BILLING_SETTLEMENT_PENDING',
              error:
                'Database schema generated, but credit settlement failed and is queued for reconciliation.',
              requestId: idempotency.requestId,
              status: settleOutcome.recovery.status,
              settlementPending: true,
              retryable: true,
              usage: {
                inputTokens: settleOutcome.recovery.inputTokens,
                outputTokens: settleOutcome.recovery.outputTokens,
                totalTokens: settleOutcome.recovery.totalTokens,
                creditsUsed: 0,
                unbilledShortfall: 0,
                source: settleOutcome.recovery.usageSource,
              },
            });
          }
          return;
        }

        if (!res.writableEnded && !res.destroyed) {
          res.json({
            ok: true,
            ...result,
            usage: {
              inputTokens: settleOutcome.data.inputTokens,
              outputTokens: settleOutcome.data.outputTokens,
              totalTokens: settleOutcome.data.estimatedTokens,
              creditsUsed: settleOutcome.data.creditsDeducted,
              unbilledShortfall: settleOutcome.data.unbilledShortfall,
              source: settleOutcome.data.usageSource,
            },
          });
        }
        return;
      }

      reservationClosed = true;
      await releaseAiCreditReservationForRequest({
        userId: adminUser.userId,
        requestId: idempotency.requestId,
        reason: 'zero_output',
      });
      if (!res.writableEnded && !res.destroyed) {
        res.json({
          ok: true,
          ...result,
          usage: {
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            totalTokens: result.usage.totalTokens,
            creditsUsed: 0,
            unbilledShortfall: 0,
            source: result.usage.source,
          },
        });
      }
    } catch (err) {
      if (err instanceof AiSchemaGenerationParseError) {
        const settleOutcome = await settleOrPreserveDbUsage(err.usage);
        if (!settleOutcome.settled) {
          if (!res.writableEnded && !res.destroyed) {
            res.status(503).json({
              ok: false,
              code: 'BILLING_SETTLEMENT_PENDING',
              error:
                'AI schema generation produced output that could not be parsed, and credit settlement is queued for reconciliation.',
              parseErrorCode: err.code,
              truncated: err.truncated,
              requestId: idempotency.requestId,
              status: settleOutcome.recovery.status,
              settlementPending: true,
              retryable: true,
              usage: {
                inputTokens: settleOutcome.recovery.inputTokens,
                outputTokens: settleOutcome.recovery.outputTokens,
                totalTokens: settleOutcome.recovery.totalTokens,
                creditsUsed: 0,
                unbilledShortfall: 0,
                source: settleOutcome.recovery.usageSource,
              },
            });
          }
          return;
        }

        if (!res.writableEnded && !res.destroyed) {
          res.status(err.status || 502).json({
            ok: false,
            error: err.message,
            code: err.code,
            truncated: err.truncated,
            usage: {
              inputTokens: settleOutcome.data.inputTokens,
              outputTokens: settleOutcome.data.outputTokens,
              totalTokens: settleOutcome.data.estimatedTokens,
              creditsUsed: settleOutcome.data.creditsDeducted,
              unbilledShortfall: settleOutcome.data.unbilledShortfall,
              source: settleOutcome.data.usageSource,
            },
          });
        }
        return;
      }

      if (!reservationClosed && !settlementAttempted && !settlementCompleted) {
        reservationClosed = true;
        await releaseAiCreditReservationForRequest({
          userId: adminUser.userId,
          requestId: idempotency.requestId,
          reason: abortController.signal.aborted
            ? 'client_aborted_db_ai_generate'
            : 'db_ai_generate_error',
        }).catch(() => {});
      }
      if (res.writableEnded || res.destroyed) {
        return;
      }
      if (isBillingMaintenanceError(err) && !res.headersSent) {
        sendBillingMaintenanceResponse(res);
        return;
      }
      const e = err as Error & { status?: number; code?: string; envVar?: string };
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || 'AI_SCHEMA_ERROR',
        envVar: e.envVar,
      });
    } finally {
      heartbeatActive = false;
      clearInterval(heartbeatTimer);
      if (inFlightHeartbeats.size > 0) {
        await Promise.allSettled(Array.from(inFlightHeartbeats));
      }
      if (!reservationClosed && !settlementAttempted && !settlementCompleted) {
        reservationClosed = true;
        await releaseAiCreditReservationForRequest({
          userId: adminUser.userId,
          requestId: idempotency.requestId,
          reason: 'unexpected_exit',
        }).catch(() => {});
      }
    }
    });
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
      const challenge = await consumeDestructiveChallenge({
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
    const challenge = await consumeDestructiveChallenge({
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
    const challenge = await consumeDestructiveChallenge({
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

  async function requireGitHubToken(
    req: express.Request,
    res: express.Response
  ): Promise<string | null> {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
      return null;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const { entry, forbidden } = await getSessionEntryForUser(sid, authUser.userId);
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

  app.get('/api/github/auth/status', async (req, res) => {
    const clientIdConfigured = Boolean(process.env['GITHUB_CLIENT_ID']?.trim());
    const clientSecretConfigured = Boolean(process.env['GITHUB_CLIENT_SECRET']?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const { entry: session } = await getSessionEntryForUser(sid, req.authUser!.userId);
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
    const { entry: session } = await getSessionEntryForUser(sid, req.authUser!.userId);

    const vercelStatus = await platformOps
      .getVercelIntegrationStatus(req.authUser!.userId)
      .catch(() => ({ configured: false, source: 'none', projectId: null, teamId: null }));

    const { getCloudProvidersStatus } = await loadCloudProviders();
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
      vercel: vercelStatus,
      aiProviders: getProviderCatalogWithStatus(),
      cloudProviders: getCloudProvidersStatus(),
      paymentProviders: getPaymentProvidersStatus(),
    });
  });

  app.get('/api/github/auth/url', async (req, res) => {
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

    try {
      const { state, nonce } = await createOAuthState(req.authUser!.userId);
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
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'OAUTH_STATE_ERROR' });
    }
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    const consumed = await consumeOAuthState(state, stateNonce);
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
      await saveSessionToken(sessionId, tokenData.access_token, ghUser, consumed.ownerUserId);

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

  app.post('/api/github/auth/logout', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const { forbidden } = await getSessionEntryForUser(sid, req.authUser!.userId);
    if (forbidden) {
      res.status(403).json({
        error: 'Forbidden: GitHub session belongs to a different user.',
        code: 'GITHUB_SESSION_FORBIDDEN',
      });
      return;
    }
    await deleteSessionToken(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.get('/api/github/repos', async (req, res) => {
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    const token = await requireGitHubToken(req, res);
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
    await revokeAccessToken(
      authUser.token,
      decodeJwtExpirySeconds(authUser.token) ?? undefined,
      authUser.userId
    );
    await deleteSessionTokensForUser(authUser.userId);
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
    if (isBillingMaintenanceError(err)) {
      sendBillingMaintenanceResponse(res);
      return;
    }
    const e = err as Error & { status?: number; code?: string; message?: string };
    const status = typeof e.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
    const rawMsg = typeof e.message === 'string' ? e.message : '';
    const upperMsg = rawMsg.toUpperCase();

    const isPostgRestError =
      upperMsg.includes('PGRST') ||
      upperMsg.includes('23505') ||
      upperMsg.includes('23503') ||
      upperMsg.includes('42P01') ||
      upperMsg.includes('RELATION') ||
      upperMsg.includes('COLUMN') ||
      upperMsg.includes('SQL') ||
      upperMsg.includes('DATABASE') ||
      upperMsg.includes('CONSTRAINT');

    const code = e.code || (status >= 500 ? 'WORKSPACE_INTERNAL_ERROR' : 'WORKSPACE_REQUEST_ERROR');
    const message =
      status >= 500 || isPostgRestError
        ? fallbackMessage
        : rawMsg || fallbackMessage;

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
      const summaryFlag = req.query.summary === '1' || req.query.summary === 'true';
      const projects = await workspaceService.listUserProjects(req.authUser!.userId, {
        summary: summaryFlag,
      });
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

  // --- Platform Operations Routes (AI History, Deployments, Env Vars, Domains, API Configs, Activity Logs) ---

  app.get('/api/projects/:projectId/ai-history', requireAuth, async (req, res) => {
    try {
      const history = await platformOps.listAiHistory(req.params.projectId, req.authUser!.userId);
      res.json({ history });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load AI generation history.');
    }
  });

  app.patch('/api/projects/:projectId/ai-history/:messageId/status', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const message = await platformOps.updateAiMessageStatus(
        req.params.projectId,
        req.params.messageId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ message });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to update AI generation status.');
    }
  });

  app.delete('/api/projects/:projectId/ai-history', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const queryFromId =
        typeof req.query.fromMessageId === 'string' && req.query.fromMessageId.trim()
          ? req.query.fromMessageId.trim()
          : undefined;
      const bodyFromId =
        req.body &&
        typeof req.body === 'object' &&
        typeof (req.body as { fromMessageId?: unknown }).fromMessageId === 'string' &&
        ((req.body as { fromMessageId: string }).fromMessageId).trim()
          ? ((req.body as { fromMessageId: string }).fromMessageId).trim()
          : undefined;
      const fromMessageId = queryFromId ?? bodyFromId;

      const result = await platformOps.deleteAiHistory(req.params.projectId, req.authUser!.userId, {
        fromMessageId,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete AI generation history.');
    }
  });

  app.get('/api/deployments/vercel/status', requireAuth, async (req, res) => {
    try {
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      const status = await platformOps.getVercelIntegrationStatus(req.authUser!.userId, projectId);
      res.json(status);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to check Vercel integration status.');
    }
  });

  app.get('/api/deployments', requireAuth, async (req, res) => {
    try {
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      const deployments = await platformOps.listDeployments(req.authUser!.userId, projectId);
      res.json({ deployments });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load deployments.');
    }
  });

  app.post('/api/deployments', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const deployment = await platformOps.createDeployment(
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({ deployment });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to create deployment.');
    }
  });

  app.get('/api/deployments/:deploymentId', requireAuth, async (req, res) => {
    try {
      const deployment = await platformOps.getDeployment(
        req.params.deploymentId,
        req.authUser!.userId
      );
      res.json({ deployment });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load deployment.');
    }
  });

  app.post('/api/deployments/:deploymentId/sync', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const deployment = await platformOps.syncDeploymentStatus(
        req.params.deploymentId,
        req.authUser!.userId
      );
      res.json({ deployment });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to sync deployment status.');
    }
  });

  app.get('/api/env-vars', requireAuth, async (req, res) => {
    try {
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      const envVars = await platformOps.listEnvVars(req.authUser!.userId, projectId);
      res.json({ envVars });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load environment variables.');
    }
  });

  app.get('/api/projects/:projectId/env-vars', requireAuth, async (req, res) => {
    try {
      const envVars = await platformOps.listEnvVars(req.authUser!.userId, req.params.projectId);
      res.json({ envVars });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load project environment variables.');
    }
  });

  app.post('/api/projects/:projectId/env-vars', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const envVar = await platformOps.upsertEnvVar(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({ envVar });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to save environment variable.');
    }
  });

  app.patch('/api/projects/:projectId/env-vars/:envVarId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const envVar = await platformOps.updateEnvVar(
        req.params.projectId,
        req.params.envVarId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ envVar });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to update environment variable.');
    }
  });

  app.delete('/api/projects/:projectId/env-vars/:envVarId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await platformOps.deleteEnvVar(
        req.params.projectId,
        req.params.envVarId,
        req.authUser!.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete environment variable.');
    }
  });

  app.get('/api/domains', requireAuth, async (req, res) => {
    try {
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      const domains = await platformOps.listDomains(req.authUser!.userId, projectId);
      res.json({ domains });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load domains.');
    }
  });

  app.get('/api/projects/:projectId/domains', requireAuth, async (req, res) => {
    try {
      const domains = await platformOps.listDomains(req.authUser!.userId, req.params.projectId);
      res.json({ domains });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load project domains.');
    }
  });

  app.post('/api/projects/:projectId/domains', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const domain = await platformOps.addDomain(
        req.params.projectId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({ domain });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to attach domain.');
    }
  });

  app.post('/api/projects/:projectId/domains/:domainId/verify', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const domain = await platformOps.verifyDomain(
        req.params.projectId,
        req.params.domainId,
        req.authUser!.userId
      );
      res.json({ domain });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to check domain verification.');
    }
  });

  app.delete('/api/projects/:projectId/domains/:domainId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await platformOps.deleteDomain(
        req.params.projectId,
        req.params.domainId,
        req.authUser!.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete domain.');
    }
  });

  app.get('/api/api-configurations', requireAuth, async (req, res) => {
    try {
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      const configurations = await platformOps.listApiConfigurations(req.authUser!.userId, projectId);
      res.json({ configurations });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load API configurations.');
    }
  });

  app.post('/api/api-configurations', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const configuration = await platformOps.upsertApiConfiguration(
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.status(201).json({ configuration });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to save API configuration.');
    }
  });

  app.patch('/api/api-configurations/:configId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const configuration = await platformOps.updateApiConfiguration(
        req.params.configId,
        req.authUser!.userId,
        (req.body ?? {}) as Record<string, unknown>
      );
      res.json({ configuration });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to update API configuration.');
    }
  });

  app.delete('/api/api-configurations/:configId', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await platformOps.deleteApiConfiguration(
        req.params.configId,
        req.authUser!.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to delete API configuration.');
    }
  });

  app.get('/api/activity-logs', requireAuth, async (req, res) => {
    try {
      const logs = await platformOps.listActivityLogs(req.authUser!.userId, {
        projectId: req.query.projectId,
        severity: req.query.severity,
        limit: req.query.limit,
      });
      res.json({ logs });
    } catch (err) {
      handleWorkspaceError(res, err, 'Failed to load activity logs.');
    }
  });

  // --- SaaS Billing, Subscriptions, Usage Metering & Payment Routes ---

  app.get('/api/billing/plans', requireAuth, async (_req, res) => {
    try {
      const plans = await getAllPlans();
      res.json({
        plans: plans.filter((p) => p.isActive),
        paymentProviders: getPaymentProvidersStatus(),
      });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to load plans.' });
    }
  });

  app.get('/api/billing/overview', requireAuth, async (req, res) => {
    const wsUser = req.authUser!;
    try {
      const overview = await getUserBillingOverview(wsUser.userId, wsUser.email);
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
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to load billing overview.' });
    }
  });

  app.post('/api/billing/subscription/downgrade-free', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    try {
      const subscription = await downgradeToFreePlan(wsUser.userId, wsUser.email);
      res.json({ ok: true, subscription });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to switch to free plan.' });
    }
  });

  app.post('/api/billing/subscription/cancel', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    const body = req.body as { immediate?: boolean };
    try {
      const subscription = await cancelUserSubscription({
        userId: wsUser.userId,
        userEmail: wsUser.email,
        immediate: Boolean(body?.immediate),
      });
      res.json({ ok: true, subscription });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.post('/api/billing/subscription/renew', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    try {
      const subscription = await renewUserSubscription(wsUser.userId, wsUser.email);
      res.json({ ok: true, subscription });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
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
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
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
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, code: e.code || 'VERIFICATION_ERROR' });
    }
  });

  app.get('/api/billing/invoices/:invoiceId', requireAuth, async (req, res) => {
    const wsUser = req.authUser!;
    try {
      const access = await getInvoiceWithAccessCheck(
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
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to load invoice.' });
    }
  });

  app.post('/api/usage/sync-metrics', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    const body = req.body as { projectCount?: number; storageMb?: number };
    try {
      const usage = await syncProjectMetrics({
        userId: wsUser.userId,
        projectCount: body?.projectCount,
        storageMb: body?.storageMb,
      });
      res.json({ ok: true, usage });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to sync usage metrics.' });
    }
  });

  app.post('/api/usage/check-project', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    const body = req.body as { currentCount?: number };
    try {
      await assertCanCreateProject(wsUser.userId, Number(body?.currentCount ?? 0));
      res.json({ ok: true, allowed: true });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 403).json({ ok: false, error: e.message, code: e.code });
    }
  });

  app.post('/api/usage/record-deployment', requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser!;
    try {
      const usage = await assertAndRecordDeployment(wsUser.userId);
      res.json({ ok: true, usage });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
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
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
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
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });

  // --- Administrator-Only Routes (Strict RBAC) ---

  app.use('/api/admin', adminRateLimiter, requireAuth, requireAdmin);

  app.get('/api/admin/overview', async (_req, res) => {
    try {
      res.json(await getAdminAnalyticsOverview());
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to load admin overview.' });
    }
  });

  app.get('/api/admin/users', async (_req, res) => {
    try {
      res.json({ users: await listUsersForAdmin() });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message || 'Failed to list users.' });
    }
  });

  app.post('/api/admin/users/:userId/role', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = req.authUser!;
    const body = req.body as { role?: AdminRoleType };
    if (!body?.role || !['user', 'admin', 'super_admin'].includes(body.role)) {
      res.status(400).json({ error: 'Valid role (user, admin, super_admin) is required.' });
      return;
    }
    try {
      const updated = await updateUserAdminRole({
        targetUserId: req.params.userId,
        nextRole: body.role,
        actorUserId: admin.userId,
        actorEmail: admin.email,
      });
      res.json({ ok: true, user: updated });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.post('/api/admin/users/:userId/credits', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = req.authUser!;
    const body = req.body as { delta?: number; reason?: string };
    try {
      const balance = await adjustCreditsByAdmin({
        targetUserId: req.params.userId,
        delta: Number(body?.delta ?? 0),
        reason: body?.reason || '',
        actorEmail: admin.email,
      });
      res.json({ ok: true, balance });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.patch('/api/admin/plans/:planId', async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const plan = await updatePlanLimitsByAdmin(
        req.params.planId as PlanId,
        req.body as Record<string, unknown>
      );
      res.json({ ok: true, plan });
    } catch (err) {
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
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
      if (isBillingMaintenanceError(err)) { sendBillingMaintenanceResponse(res); return; }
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
  if (!isBillingWriteQuiesceEnabled()) {
    void syncBillingToPostgresIfConfigured();
  }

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
    app.use('/monaco', (_req, res) => {
      res.status(404).type('text/plain').send('Monaco asset not found.');
    });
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

