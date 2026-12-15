import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isServerlessRuntime } from '../config/runtime.ts';
import { getSupabaseEnvFlags, getSupabasePgPool } from './supabaseService.ts';

export type PlanTier = 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';
export type PlanId = 'free' | 'starter' | 'pro' | 'enterprise';
export type BillingCycle = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'trialing' | 'pending_payment';
export type PaymentProviderId = 'stripe' | 'razorpay';
export type PaymentStatus = 'created' | 'succeeded' | 'failed' | 'refunded';
export type AdminRoleType = 'user' | 'admin' | 'super_admin';

export interface SubscriptionPlanRecord {
  id: PlanId;
  tier: PlanTier;
  name: string;
  tagline: string;
  monthlyPriceCents: number;
  yearlyPriceCents: number;
  currency: string;
  monthlyAiCredits: number;
  maxProjects: number;
  allowedAiProviders: string[];
  allowedAiModels: string[];
  cloudExecutionMinutes: number;
  storageLimitMb: number;
  maxDeploymentsPerMonth: number;
  githubIntegration: boolean;
  customDomains: boolean;
  priorityProcessing: boolean;
  teamCollaboration: boolean;
  advancedPermissions: boolean;
  customInfrastructure: boolean;
  prioritySupport: boolean;
  isCustomPricing: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface AdminRoleRecord {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRoleType;
  grantedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserSubscriptionRecord {
  id: string;
  userId: string;
  userEmail: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  provider: PaymentProviderId | 'internal';
  providerSubscriptionId: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  subscriptionId: string | null;
  planId: PlanId;
  billingCycle: BillingCycle;
  provider: PaymentProviderId;
  providerOrderOrSessionId: string;
  providerPaymentId: string | null;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  failureReason: string | null;
  refundedAmountCents: number;
  refundedAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  userId: string;
  userEmail: string;
  paymentId: string;
  planId: PlanId;
  planName: string;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
  status: 'paid' | 'void' | 'refunded';
  periodStart: string;
  periodEnd: string;
  issuedAt: string;
}

export interface UsageRecord {
  id: string;
  userId: string;
  periodKey: string; // 'YYYY-MM'
  aiTokens: number;
  aiGenerations: number;
  aiProviderUsage: Record<string, { tokens: number; generations: number }>;
  cloudExecutionMinutes: number;
  workspaceHours: number;
  storageMb: number;
  deploymentsCount: number;
  projectCount: number;
  updatedAt: string;
}

export interface CreditBalanceRecord {
  userId: string;
  balance: number;
  monthlyAllowance: number;
  periodKey: string;
  updatedAt: string;
}

export interface CreditTransactionRecord {
  id: string;
  userId: string;
  delta: number;
  balanceAfter: number;
  kind: 'plan_grant' | 'ai_usage' | 'cloud_usage' | 'admin_adjustment' | 'refund_clawback';
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface BillingEventRecord {
  id: string;
  provider: string;
  eventId: string;
  eventType: string;
  userId: string | null;
  payload: Record<string, unknown>;
  processedAt: string;
}

export interface BillingStateSnapshot {
  subscriptionPlans: SubscriptionPlanRecord[];
  adminRoles: AdminRoleRecord[];
  userSubscriptions: UserSubscriptionRecord[];
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  usageRecords: UsageRecord[];
  creditBalances: CreditBalanceRecord[];
  creditTransactions: CreditTransactionRecord[];
  billingEvents: BillingEventRecord[];
}

export function getCurrentPeriodKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getDefaultPlans(): SubscriptionPlanRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'free',
      tier: 'FREE',
      name: 'Free',
      tagline: 'Explore AI scaffolding, browser live preview, and local workspace drafts.',
      monthlyPriceCents: 0,
      yearlyPriceCents: 0,
      currency: 'USD',
      monthlyAiCredits: 100,
      maxProjects: 3,
      allowedAiProviders: ['gemini'],
      allowedAiModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      cloudExecutionMinutes: 30,
      storageLimitMb: 250,
      maxDeploymentsPerMonth: 10,
      githubIntegration: false,
      customDomains: false,
      priorityProcessing: false,
      teamCollaboration: false,
      advancedPermissions: false,
      customInfrastructure: false,
      prioritySupport: false,
      isCustomPricing: false,
      isActive: true,
      updatedAt: now,
    },
    {
      id: 'starter',
      tier: 'STARTER',
      name: 'Starter',
      tagline: 'For solo builders shipping real apps with GitHub sync and multi-provider AI.',
      monthlyPriceCents: 1900,
      yearlyPriceCents: 18000,
      currency: 'USD',
      monthlyAiCredits: 1500,
      maxProjects: 15,
      allowedAiProviders: ['gemini', 'openai', 'anthropic'],
      allowedAiModels: [
        'gemini-3.5-flash-lite',
        'gemini-4-hydrogen',
        'gpt-4.1-mini',
        'claude-3-7-sonnet-latest',
      ],
      cloudExecutionMinutes: 300,
      storageLimitMb: 2048,
      maxDeploymentsPerMonth: 100,
      githubIntegration: true,
      customDomains: false,
      priorityProcessing: false,
      teamCollaboration: false,
      advancedPermissions: false,
      customInfrastructure: false,
      prioritySupport: false,
      isCustomPricing: false,
      isActive: true,
      updatedAt: now,
    },
    {
      id: 'pro',
      tier: 'PRO',
      name: 'Pro',
      tagline: 'Production engineering velocity with advanced models, custom domains, and priority queues.',
      monthlyPriceCents: 4900,
      yearlyPriceCents: 46800,
      currency: 'USD',
      monthlyAiCredits: 6000,
      maxProjects: 100,
      allowedAiProviders: ['gemini', 'openai', 'anthropic'],
      allowedAiModels: [
        'gemini-4-hydrogen',
        'gemini-3.5-flash-lite',
        'gpt-4.1',
        'gpt-4.1-mini',
        'claude-sonnet-4-20250514',
        'claude-3-7-sonnet-latest',
      ],
      cloudExecutionMinutes: 1500,
      storageLimitMb: 20480,
      maxDeploymentsPerMonth: 1000,
      githubIntegration: true,
      customDomains: true,
      priorityProcessing: true,
      teamCollaboration: false,
      advancedPermissions: false,
      customInfrastructure: false,
      prioritySupport: false,
      isCustomPricing: false,
      isActive: true,
      updatedAt: now,
    },
    {
      id: 'enterprise',
      tier: 'ENTERPRISE',
      name: 'Enterprise',
      tagline: 'Custom usage quotas, team collaboration, RBAC governance, and dedicated infrastructure.',
      monthlyPriceCents: 29900,
      yearlyPriceCents: 299000,
      currency: 'USD',
      monthlyAiCredits: 50000,
      maxProjects: 1000,
      allowedAiProviders: ['gemini', 'openai', 'anthropic'],
      allowedAiModels: [
        'gemini-4-hydrogen',
        'gemini-3.5-flash-lite',
        'gpt-4.1',
        'gpt-4.1-mini',
        'claude-sonnet-4-20250514',
        'claude-3-7-sonnet-latest',
      ],
      cloudExecutionMinutes: 10000,
      storageLimitMb: 204800,
      maxDeploymentsPerMonth: 10000,
      githubIntegration: true,
      customDomains: true,
      priorityProcessing: true,
      teamCollaboration: true,
      advancedPermissions: true,
      customInfrastructure: true,
      prioritySupport: true,
      isCustomPricing: true,
      isActive: true,
      updatedAt: now,
    },
  ];
}

export function getConfiguredAdminEmails(): Set<string> {
  const fromEnv = (process.env['ADMIN_EMAILS'] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(fromEnv);
}

function createInitialState(): BillingStateSnapshot {
  return {
    subscriptionPlans: getDefaultPlans(),
    adminRoles: [],
    userSubscriptions: [],
    payments: [],
    invoices: [],
    usageRecords: [],
    creditBalances: [],
    creditTransactions: [],
    billingEvents: [],
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(DATA_DIR, 'billing-state.json');

const globalState = globalThis as typeof globalThis & {
  __pfBillingState?: BillingStateSnapshot;
  __pfPgSchemaReady?: boolean;
  __pfBillingServerlessWarned?: boolean;
};

function loadStateFromDisk(): BillingStateSnapshot {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BillingStateSnapshot>;
      if (parsed && Array.isArray(parsed.subscriptionPlans) && parsed.subscriptionPlans.length >= 4) {
        return {
          subscriptionPlans: parsed.subscriptionPlans,
          adminRoles: Array.isArray(parsed.adminRoles) ? parsed.adminRoles : createInitialState().adminRoles,
          userSubscriptions: Array.isArray(parsed.userSubscriptions) ? parsed.userSubscriptions : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
          usageRecords: Array.isArray(parsed.usageRecords) ? parsed.usageRecords : [],
          creditBalances: Array.isArray(parsed.creditBalances) ? parsed.creditBalances : [],
          creditTransactions: Array.isArray(parsed.creditTransactions) ? parsed.creditTransactions : [],
          billingEvents: Array.isArray(parsed.billingEvents) ? parsed.billingEvents : [],
        };
      }
    }
  } catch (err) {
    console.warn('Could not load local billing state; initializing fresh server store:', err);
  }
  const initial = createInitialState();
  persistStateToDisk(initial);
  return initial;
}

function persistStateToDisk(state: BillingStateSnapshot) {
  if (isServerlessRuntime()) {
    if (!globalState.__pfBillingServerlessWarned) {
      globalState.__pfBillingServerlessWarned = true;
      console.warn(
        '[ProjectForge] Serverless runtime detected: local .data/billing-state.json writes are disabled. Configure Supabase Postgres billing persistence to retain changes across invocations.'
      );
    }
    return;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.warn('Unable to persist local billing state:', err);
  }
}

export function getBillingState(): BillingStateSnapshot {
  if (!globalState.__pfBillingState) {
    globalState.__pfBillingState = loadStateFromDisk();
  }
  return globalState.__pfBillingState;
}

export function commitBillingState(): void {
  const state = getBillingState();
  persistStateToDisk(state);
}

export function makeUserIdFromEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const digest = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12);
  return `usr_${digest}`;
}

export function ensureUserBillingAccount(params: {
  userId: string;
  email: string;
  displayName?: string;
  emailConfirmed?: boolean;
  resolvedRole?: AdminRoleType;
}): AdminRoleRecord {
  const userId = params.userId.trim();
  const email = params.email.trim().toLowerCase();
  const state = getBillingState();
  const configuredAdmins = getConfiguredAdminEmails();
  const now = new Date().toISOString();
  const periodKey = getCurrentPeriodKey();

  const defaultRole: AdminRoleType =
    params.resolvedRole ??
    (params.emailConfirmed && configuredAdmins.has(email) ? 'admin' : 'user');

  let userRole = state.adminRoles.find((r) => r.userId === userId);
  if (!userRole) {
    userRole = {
      userId,
      email,
      displayName: params.displayName?.trim() || email.split('@')[0] || 'Developer',
      role: defaultRole,
      grantedBy: defaultRole !== 'user' ? 'system' : null,
      createdAt: now,
      updatedAt: now,
    };
    state.adminRoles.push(userRole);
  } else {
    if (params.displayName?.trim() && userRole.displayName !== params.displayName.trim()) {
      userRole.displayName = params.displayName.trim();
      userRole.updatedAt = now;
    }
    if (userRole.email !== email) {
      userRole.email = email;
      userRole.updatedAt = now;
    }
    if (params.resolvedRole && params.resolvedRole !== userRole.role) {
      userRole.role = params.resolvedRole;
      userRole.updatedAt = now;
    }
  }

  const hasActiveSub = state.userSubscriptions.some(
    (s) => s.userId === userRole!.userId && s.status === 'active'
  );
  if (!hasActiveSub) {
    const freePlan = state.subscriptionPlans.find((p) => p.id === 'free') ?? getDefaultPlans()[0];
    state.userSubscriptions.push({
      id: `sub_${crypto.randomUUID()}`,
      userId: userRole.userId,
      userEmail: userRole.email,
      planId: 'free',
      billingCycle: 'monthly',
      status: 'active',
      provider: 'internal',
      providerSubscriptionId: null,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: now,
      updatedAt: now,
    });

    if (!state.creditBalances.some((c) => c.userId === userRole!.userId)) {
      state.creditBalances.push({
        userId: userRole.userId,
        balance: freePlan.monthlyAiCredits,
        monthlyAllowance: freePlan.monthlyAiCredits,
        periodKey,
        updatedAt: now,
      });
    }
  }

  if (!state.usageRecords.some((u) => u.userId === userRole!.userId && u.periodKey === periodKey)) {
    state.usageRecords.push({
      id: `usg_${crypto.randomUUID()}`,
      userId: userRole.userId,
      periodKey,
      aiTokens: 0,
      aiGenerations: 0,
      aiProviderUsage: {},
      cloudExecutionMinutes: 0,
      workspaceHours: 0,
      storageMb: 0,
      deploymentsCount: 0,
      projectCount: 0,
      updatedAt: now,
    });
  }

  commitBillingState();
  return userRole;
}

/**
 * Optional PostgreSQL schema synchronization when SUPABASE_DB_URL is configured.
 * Runs non-blockingly and mirrors core plan/payment/invoice/usage tables if connected.
 */
export async function syncBillingToPostgresIfConfigured(): Promise<void> {
  const { dbUrlConfigured } = getSupabaseEnvFlags();
  if (!dbUrlConfigured || globalState.__pfPgSchemaReady) return;
  try {
    const schemaPath = path.resolve(process.cwd(), 'supabase/migrations/20261214_billing_schema.sql');
    if (fs.existsSync(schemaPath)) {
      const ddl = fs.readFileSync(schemaPath, 'utf8');
      const pool = getSupabasePgPool();
      await pool.query(ddl);
      globalState.__pfPgSchemaReady = true;
    }
  } catch (err) {
    console.warn('Optional Supabase billing schema sync skipped:', err instanceof Error ? err.message : err);
  }
}
