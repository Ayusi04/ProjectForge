import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isServerlessRuntime } from '../config/runtime.ts';
import {
  getSupabaseAdminClient,
  getSupabaseEnvFlags,
  getSupabasePgPool,
} from './supabaseService.ts';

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

export interface BillingRepository {
  readonly isPersistentDb: boolean;
  // Plans
  listPlans(): Promise<SubscriptionPlanRecord[]>;
  getPlanById(planId: string): Promise<SubscriptionPlanRecord | null>;
  updatePlan(planId: PlanId, updated: SubscriptionPlanRecord): Promise<SubscriptionPlanRecord>;

  // Admin roles / users
  listAdminRoles(): Promise<AdminRoleRecord[]>;
  getAdminRole(userId: string): Promise<AdminRoleRecord | null>;
  upsertAdminRole(record: AdminRoleRecord): Promise<AdminRoleRecord>;

  // Subscriptions
  listSubscriptions(userId?: string): Promise<UserSubscriptionRecord[]>;
  getActiveSubscription(userId: string): Promise<UserSubscriptionRecord | null>;
  getSubscriptionById(id: string): Promise<UserSubscriptionRecord | null>;
  insertSubscription(sub: UserSubscriptionRecord): Promise<UserSubscriptionRecord>;
  cancelActiveSubscriptions(userId: string, canceledAt: string): Promise<void>;
  updateSubscription(id: string, patch: Partial<UserSubscriptionRecord>): Promise<UserSubscriptionRecord>;

  // Payments
  listPayments(userId?: string, limit?: number): Promise<PaymentRecord[]>;
  getPaymentById(id: string): Promise<PaymentRecord | null>;
  findPaymentByOrderOrSession(
    provider: PaymentProviderId,
    orderOrSessionId: string
  ): Promise<PaymentRecord | null>;
  findPaymentByProviderPaymentId(
    provider: PaymentProviderId,
    providerPaymentId: string
  ): Promise<PaymentRecord | null>;
  insertPayment(payment: PaymentRecord): Promise<PaymentRecord>;
  updatePayment(id: string, patch: Partial<PaymentRecord>): Promise<PaymentRecord>;

  // Invoices
  listInvoices(userId?: string, limit?: number): Promise<InvoiceRecord[]>;
  getInvoiceById(id: string): Promise<InvoiceRecord | null>;
  getInvoiceByPaymentId(paymentId: string): Promise<InvoiceRecord | null>;
  countInvoices(): Promise<number>;
  insertInvoice(invoice: InvoiceRecord): Promise<InvoiceRecord>;
  markInvoicesRefundedByPaymentId(paymentId: string): Promise<void>;

  // Usage records
  listUsageRecords(userId?: string, periodKey?: string): Promise<UsageRecord[]>;
  getUsageRecord(userId: string, periodKey: string): Promise<UsageRecord | null>;
  insertOrGetUsageRecord(record: UsageRecord): Promise<UsageRecord>;
  updateUsageRecord(id: string, patch: Partial<UsageRecord>): Promise<UsageRecord>;

  // Credits
  getCreditBalance(userId: string): Promise<CreditBalanceRecord | null>;
  insertCreditBalanceIfMissing(record: CreditBalanceRecord): Promise<{ created: boolean; record: CreditBalanceRecord }>;
  upsertCreditBalance(record: CreditBalanceRecord): Promise<CreditBalanceRecord>;
  rolloverCreditBalanceIfPeriodMatches(
    userId: string,
    previousPeriodKey: string,
    nextRecord: CreditBalanceRecord
  ): Promise<{ updated: boolean; record: CreditBalanceRecord }>;
  conditionalDeductCredits(
    userId: string,
    amount: number,
    updatedAt: string
  ): Promise<{ deducted: boolean; record: CreditBalanceRecord | null }>;
  insertCreditTransaction(tx: CreditTransactionRecord): Promise<CreditTransactionRecord>;
  listCreditTransactions(userId: string, limit?: number): Promise<CreditTransactionRecord[]>;

  // Billing events (webhooks)
  getBillingEventByEventId(eventId: string): Promise<BillingEventRecord | null>;
  insertBillingEventIdempotent(
    evt: BillingEventRecord
  ): Promise<{ inserted: boolean; event: BillingEventRecord }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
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
  __pfBillingTestRepo?: BillingRepository | null;
  __pfBillingPlansSeeded?: boolean;
};

function loadStateFromDisk(): BillingStateSnapshot {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BillingStateSnapshot>;
      if (parsed && Array.isArray(parsed.subscriptionPlans) && parsed.subscriptionPlans.length >= 4) {
        return {
          subscriptionPlans: parsed.subscriptionPlans,
          adminRoles: Array.isArray(parsed.adminRoles) ? parsed.adminRoles : [],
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
        '[ProjectForge] Serverless runtime without Supabase billing DB: local .data/billing-state.json writes are disabled.'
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

export function isBillingDbConfigured(): boolean {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}

export function setBillingRepositoryForTests(repo: BillingRepository | null): void {
  globalState.__pfBillingTestRepo = repo;
  globalState.__pfBillingPlansSeeded = false;
}

// --- Supabase Row Mappers ---

interface DbPlanRow {
  id: PlanId;
  tier: PlanTier;
  name: string;
  tagline: string;
  monthly_price_cents: number;
  yearly_price_cents: number;
  currency: string;
  monthly_ai_credits: number;
  max_projects: number;
  allowed_ai_providers: string[] | null;
  allowed_ai_models: string[] | null;
  cloud_execution_minutes: number;
  storage_limit_mb: number;
  max_deployments_per_month: number;
  github_integration: boolean;
  custom_domains: boolean;
  priority_processing: boolean;
  team_collaboration: boolean;
  advanced_permissions: boolean;
  custom_infrastructure: boolean;
  priority_support: boolean;
  is_custom_pricing: boolean;
  is_active: boolean;
  updated_at: string;
}

interface DbAdminRoleRow {
  user_id: string;
  email: string;
  display_name: string;
  role: AdminRoleType;
  granted_by: string | null;
  created_at: string;
  updated_at: string;
}

interface DbSubscriptionRow {
  id: string;
  user_id: string;
  user_email: string;
  plan_id: PlanId;
  billing_cycle: BillingCycle;
  status: SubscriptionStatus;
  provider: PaymentProviderId | 'internal';
  provider_subscription_id: string | null;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  canceled_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DbPaymentRow {
  id: string;
  user_id: string;
  user_email: string;
  subscription_id: string | null;
  plan_id: PlanId;
  billing_cycle: BillingCycle;
  provider: PaymentProviderId;
  provider_order_or_session_id: string;
  provider_payment_id: string | null;
  amount_cents: number;
  currency: string;
  status: PaymentStatus;
  failure_reason: string | null;
  refunded_amount_cents: number;
  refunded_at: string | null;
  verified_at: string | null;
  created_at: string;
}

interface DbInvoiceRow {
  id: string;
  invoice_number: string;
  user_id: string;
  user_email: string;
  payment_id: string;
  plan_id: PlanId;
  plan_name: string | null;
  billing_cycle: BillingCycle;
  amount_cents: number;
  currency: string;
  status: 'paid' | 'void' | 'refunded';
  period_start: string;
  period_end: string;
  issued_at: string;
}

interface DbUsageRow {
  id: string;
  user_id: string;
  period_key: string;
  ai_tokens: number;
  ai_generations: number;
  ai_provider_usage: Record<string, { tokens: number; generations: number }> | null;
  cloud_execution_minutes: number | string;
  workspace_hours: number | string;
  storage_mb: number | string;
  deployments_count: number;
  project_count: number;
  updated_at: string;
}

interface DbCreditBalanceRow {
  user_id: string;
  balance: number;
  monthly_allowance: number;
  period_key: string;
  updated_at: string;
}

interface DbCreditTxRow {
  id: string;
  user_id: string;
  delta: number;
  balance_after: number;
  kind: CreditTransactionRecord['kind'];
  reference_id: string | null;
  description: string;
  created_at: string;
}

interface DbBillingEventRow {
  id: string;
  provider: string;
  event_id: string;
  event_type: string;
  user_id: string | null;
  payload: Record<string, unknown> | null;
  processed_at: string;
}

const PLAN_ORDER: Record<string, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  enterprise: 3,
};

function mapPlanFromDb(row: DbPlanRow): SubscriptionPlanRecord {
  return {
    id: row.id,
    tier: row.tier,
    name: row.name,
    tagline: row.tagline,
    monthlyPriceCents: Number(row.monthly_price_cents),
    yearlyPriceCents: Number(row.yearly_price_cents),
    currency: row.currency,
    monthlyAiCredits: Number(row.monthly_ai_credits),
    maxProjects: Number(row.max_projects),
    allowedAiProviders: Array.isArray(row.allowed_ai_providers) ? row.allowed_ai_providers : ['gemini'],
    allowedAiModels: Array.isArray(row.allowed_ai_models) ? row.allowed_ai_models : [],
    cloudExecutionMinutes: Number(row.cloud_execution_minutes),
    storageLimitMb: Number(row.storage_limit_mb),
    maxDeploymentsPerMonth: Number(row.max_deployments_per_month),
    githubIntegration: Boolean(row.github_integration),
    customDomains: Boolean(row.custom_domains),
    priorityProcessing: Boolean(row.priority_processing),
    teamCollaboration: Boolean(row.team_collaboration),
    advancedPermissions: Boolean(row.advanced_permissions),
    customInfrastructure: Boolean(row.custom_infrastructure),
    prioritySupport: Boolean(row.priority_support),
    isCustomPricing: Boolean(row.is_custom_pricing),
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at,
  };
}

function mapPlanToDb(plan: SubscriptionPlanRecord): DbPlanRow {
  return {
    id: plan.id,
    tier: plan.tier,
    name: plan.name,
    tagline: plan.tagline,
    monthly_price_cents: plan.monthlyPriceCents,
    yearly_price_cents: plan.yearlyPriceCents,
    currency: plan.currency,
    monthly_ai_credits: plan.monthlyAiCredits,
    max_projects: plan.maxProjects,
    allowed_ai_providers: plan.allowedAiProviders,
    allowed_ai_models: plan.allowedAiModels,
    cloud_execution_minutes: plan.cloudExecutionMinutes,
    storage_limit_mb: plan.storageLimitMb,
    max_deployments_per_month: plan.maxDeploymentsPerMonth,
    github_integration: plan.githubIntegration,
    custom_domains: plan.customDomains,
    priority_processing: plan.priorityProcessing,
    team_collaboration: plan.teamCollaboration,
    advanced_permissions: plan.advancedPermissions,
    custom_infrastructure: plan.customInfrastructure,
    priority_support: plan.prioritySupport,
    is_custom_pricing: plan.isCustomPricing,
    is_active: plan.isActive,
    updated_at: plan.updatedAt,
  };
}

function mapAdminRoleFromDb(row: DbAdminRoleRow): AdminRoleRecord {
  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    grantedBy: row.granted_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSubscriptionFromDb(row: DbSubscriptionRow): UserSubscriptionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    planId: row.plan_id,
    billingCycle: row.billing_cycle,
    status: row.status,
    provider: row.provider,
    providerSubscriptionId: row.provider_subscription_id,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    canceledAt: row.canceled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPaymentFromDb(row: DbPaymentRow): PaymentRecord {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email ?? '',
    subscriptionId: row.subscription_id,
    planId: row.plan_id,
    billingCycle: row.billing_cycle,
    provider: row.provider,
    providerOrderOrSessionId: row.provider_order_or_session_id,
    providerPaymentId: row.provider_payment_id,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    status: row.status,
    failureReason: row.failure_reason,
    refundedAmountCents: Number(row.refunded_amount_cents ?? 0),
    refundedAt: row.refunded_at,
    verifiedAt: row.verified_at,
    createdAt: row.created_at,
  };
}

function mapInvoiceFromDb(row: DbInvoiceRow): InvoiceRecord {
  const fallbackName = row.plan_id ? row.plan_id.charAt(0).toUpperCase() + row.plan_id.slice(1) : 'Plan';
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    userId: row.user_id,
    userEmail: row.user_email,
    paymentId: row.payment_id,
    planId: row.plan_id,
    planName: row.plan_name && row.plan_name.trim() ? row.plan_name : fallbackName,
    billingCycle: row.billing_cycle,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    status: row.status,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    issuedAt: row.issued_at,
  };
}

function mapUsageFromDb(row: DbUsageRow): UsageRecord {
  return {
    id: row.id,
    userId: row.user_id,
    periodKey: row.period_key,
    aiTokens: Number(row.ai_tokens ?? 0),
    aiGenerations: Number(row.ai_generations ?? 0),
    aiProviderUsage:
      row.ai_provider_usage && typeof row.ai_provider_usage === 'object'
        ? row.ai_provider_usage
        : {},
    cloudExecutionMinutes: Number(row.cloud_execution_minutes ?? 0),
    workspaceHours: Number(row.workspace_hours ?? 0),
    storageMb: Number(row.storage_mb ?? 0),
    deploymentsCount: Number(row.deployments_count ?? 0),
    projectCount: Number(row.project_count ?? 0),
    updatedAt: row.updated_at,
  };
}

function mapCreditBalanceFromDb(row: DbCreditBalanceRow): CreditBalanceRecord {
  return {
    userId: row.user_id,
    balance: Number(row.balance),
    monthlyAllowance: Number(row.monthly_allowance),
    periodKey: row.period_key,
    updatedAt: row.updated_at,
  };
}

function mapCreditTxFromDb(row: DbCreditTxRow): CreditTransactionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    delta: Number(row.delta),
    balanceAfter: Number(row.balance_after),
    kind: row.kind,
    referenceId: row.reference_id,
    description: row.description,
    createdAt: row.created_at,
  };
}

function mapBillingEventFromDb(row: DbBillingEventRow): BillingEventRecord {
  return {
    id: row.id,
    provider: row.provider,
    eventId: row.event_id,
    eventType: row.event_type,
    userId: row.user_id,
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    processedAt: row.processed_at,
  };
}

function throwBillingDbError(operation: string, err: { message?: string; code?: string }): never {
  throw Object.assign(
    new Error(`Billing database error during ${operation}: ${err.message || 'Unknown error'}`),
    { status: 500, code: err.code || 'BILLING_DB_ERROR' }
  );
}

// --- Supabase Persistent Repository ---

function createSupabaseBillingRepository(): BillingRepository {
  async function ensurePlansSeeded() {
    if (globalState.__pfBillingPlansSeeded) return;
    const client = getSupabaseAdminClient();
    const defaults = getDefaultPlans().map(mapPlanToDb);
    const { error } = await client
      .from('subscription_plans')
      .upsert(defaults, { onConflict: 'id', ignoreDuplicates: true });
    if (error) {
      throwBillingDbError('seed subscription_plans', error);
    }
    globalState.__pfBillingPlansSeeded = true;
  }

  return {
    isPersistentDb: true,

    async listPlans() {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from('subscription_plans').select('*');
      if (error) throwBillingDbError('listPlans', error);
      const rows = (data ?? []) as DbPlanRow[];
      return rows
        .map(mapPlanFromDb)
        .sort((a, b) => (PLAN_ORDER[a.id] ?? 99) - (PLAN_ORDER[b.id] ?? 99));
    },

    async getPlanById(planId) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('subscription_plans')
        .select('*')
        .eq('id', planId)
        .maybeSingle();
      if (error) throwBillingDbError('getPlanById', error);
      return data ? mapPlanFromDb(data as DbPlanRow) : null;
    },

    async updatePlan(planId, updated) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const row = mapPlanToDb(updated);
      const { data, error } = await client
        .from('subscription_plans')
        .update(row)
        .eq('id', planId)
        .select('*')
        .maybeSingle();
      if (error) throwBillingDbError('updatePlan', error);
      if (!data) {
        throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
      }
      return mapPlanFromDb(data as DbPlanRow);
    },

    async listAdminRoles() {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('admin_roles')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throwBillingDbError('listAdminRoles', error);
      return ((data ?? []) as DbAdminRoleRow[]).map(mapAdminRoleFromDb);
    },

    async getAdminRole(userId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('admin_roles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throwBillingDbError('getAdminRole', error);
      return data ? mapAdminRoleFromDb(data as DbAdminRoleRow) : null;
    },

    async upsertAdminRole(record) {
      const client = getSupabaseAdminClient();
      const payload = {
        user_id: record.userId,
        email: record.email,
        display_name: record.displayName,
        role: record.role,
        granted_by: record.grantedBy,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      };
      const { data, error } = await client
        .from('admin_roles')
        .upsert(payload, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) {
        // Handle edge case where legacy email already existed under another key
        if (error.code === '23505') {
          const { data: updatedByEmail, error: emailErr } = await client
            .from('admin_roles')
            .update({
              user_id: record.userId,
              display_name: record.displayName,
              role: record.role,
              granted_by: record.grantedBy,
              updated_at: record.updatedAt,
            })
            .eq('email', record.email)
            .select('*')
            .maybeSingle();
          if (!emailErr && updatedByEmail) {
            return mapAdminRoleFromDb(updatedByEmail as DbAdminRoleRow);
          }
        }
        throwBillingDbError('upsertAdminRole', error);
      }
      return mapAdminRoleFromDb(data as DbAdminRoleRow);
    },

    async listSubscriptions(userId) {
      const client = getSupabaseAdminClient();
      let query = client
        .from('user_subscriptions')
        .select('*')
        .order('created_at', { ascending: false });
      if (userId) {
        query = query.eq('user_id', userId);
      }
      const { data, error } = await query;
      if (error) throwBillingDbError('listSubscriptions', error);
      return ((data ?? []) as DbSubscriptionRow[]).map(mapSubscriptionFromDb);
    },

    async getActiveSubscription(userId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('user_subscriptions')
        .select('*')
        .eq('user_id', userId)
        .in('status', ['active', 'trialing'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throwBillingDbError('getActiveSubscription', error);
      return data ? mapSubscriptionFromDb(data as DbSubscriptionRow) : null;
    },

    async getSubscriptionById(id) {
      if (!isValidUuid(id)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('user_subscriptions')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throwBillingDbError('getSubscriptionById', error);
      return data ? mapSubscriptionFromDb(data as DbSubscriptionRow) : null;
    },

    async insertSubscription(sub) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('user_subscriptions')
        .insert({
          id: sub.id,
          user_id: sub.userId,
          user_email: sub.userEmail,
          plan_id: sub.planId,
          billing_cycle: sub.billingCycle,
          status: sub.status,
          provider: sub.provider,
          provider_subscription_id: sub.providerSubscriptionId,
          current_period_start: sub.currentPeriodStart,
          current_period_end: sub.currentPeriodEnd,
          cancel_at_period_end: sub.cancelAtPeriodEnd,
          canceled_at: sub.canceledAt,
          created_at: sub.createdAt,
          updated_at: sub.updatedAt,
        })
        .select('*')
        .single();
      if (error) throwBillingDbError('insertSubscription', error);
      return mapSubscriptionFromDb(data as DbSubscriptionRow);
    },

    async cancelActiveSubscriptions(userId, canceledAt) {
      const client = getSupabaseAdminClient();
      const { error } = await client
        .from('user_subscriptions')
        .update({
          status: 'canceled',
          canceled_at: canceledAt,
          updated_at: canceledAt,
        })
        .eq('user_id', userId)
        .eq('status', 'active');
      if (error) throwBillingDbError('cancelActiveSubscriptions', error);
    },

    async updateSubscription(id, patch) {
      const client = getSupabaseAdminClient();
      const dbPatch: Record<string, unknown> = {};
      if (patch.status !== undefined) dbPatch['status'] = patch.status;
      if (patch.cancelAtPeriodEnd !== undefined) dbPatch['cancel_at_period_end'] = patch.cancelAtPeriodEnd;
      if (patch.canceledAt !== undefined) dbPatch['canceled_at'] = patch.canceledAt;
      if (patch.currentPeriodStart !== undefined) dbPatch['current_period_start'] = patch.currentPeriodStart;
      if (patch.currentPeriodEnd !== undefined) dbPatch['current_period_end'] = patch.currentPeriodEnd;
      if (patch.updatedAt !== undefined) dbPatch['updated_at'] = patch.updatedAt;
      const { data, error } = await client
        .from('user_subscriptions')
        .update(dbPatch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throwBillingDbError('updateSubscription', error);
      return mapSubscriptionFromDb(data as DbSubscriptionRow);
    },

    async listPayments(userId, limit = 100) {
      const client = getSupabaseAdminClient();
      let query = client
        .from('payments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (userId) {
        query = query.eq('user_id', userId);
      }
      const { data, error } = await query;
      if (error) throwBillingDbError('listPayments', error);
      return ((data ?? []) as DbPaymentRow[]).map(mapPaymentFromDb);
    },

    async getPaymentById(id) {
      if (!isValidUuid(id)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('payments')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throwBillingDbError('getPaymentById', error);
      return data ? mapPaymentFromDb(data as DbPaymentRow) : null;
    },

    async findPaymentByOrderOrSession(provider, orderOrSessionId) {
      const client = getSupabaseAdminClient();
      const { data: bySession, error: e1 } = await client
        .from('payments')
        .select('*')
        .eq('provider', provider)
        .eq('provider_order_or_session_id', orderOrSessionId)
        .maybeSingle();
      if (e1) throwBillingDbError('findPaymentByOrderOrSession', e1);
      if (bySession) return mapPaymentFromDb(bySession as DbPaymentRow);

      if (isValidUuid(orderOrSessionId)) {
        const { data: byId, error: e2 } = await client
          .from('payments')
          .select('*')
          .eq('provider', provider)
          .eq('id', orderOrSessionId)
          .maybeSingle();
        if (e2) throwBillingDbError('findPaymentByOrderOrSession.byId', e2);
        if (byId) return mapPaymentFromDb(byId as DbPaymentRow);
      }
      return null;
    },

    async findPaymentByProviderPaymentId(provider, providerPaymentId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('payments')
        .select('*')
        .eq('provider', provider)
        .eq('provider_payment_id', providerPaymentId)
        .maybeSingle();
      if (error) throwBillingDbError('findPaymentByProviderPaymentId', error);
      return data ? mapPaymentFromDb(data as DbPaymentRow) : null;
    },

    async insertPayment(payment) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('payments')
        .insert({
          id: payment.id,
          user_id: payment.userId,
          user_email: payment.userEmail,
          subscription_id: payment.subscriptionId,
          plan_id: payment.planId,
          billing_cycle: payment.billingCycle,
          provider: payment.provider,
          provider_order_or_session_id: payment.providerOrderOrSessionId,
          provider_payment_id: payment.providerPaymentId,
          amount_cents: payment.amountCents,
          currency: payment.currency,
          status: payment.status,
          failure_reason: payment.failureReason,
          refunded_amount_cents: payment.refundedAmountCents,
          refunded_at: payment.refundedAt,
          verified_at: payment.verifiedAt,
          created_at: payment.createdAt,
        })
        .select('*')
        .single();
      if (error) throwBillingDbError('insertPayment', error);
      return mapPaymentFromDb(data as DbPaymentRow);
    },

    async updatePayment(id, patch) {
      const client = getSupabaseAdminClient();
      const dbPatch: Record<string, unknown> = {};
      if (patch.subscriptionId !== undefined) dbPatch['subscription_id'] = patch.subscriptionId;
      if (patch.providerPaymentId !== undefined) dbPatch['provider_payment_id'] = patch.providerPaymentId;
      if (patch.status !== undefined) dbPatch['status'] = patch.status;
      if (patch.failureReason !== undefined) dbPatch['failure_reason'] = patch.failureReason;
      if (patch.refundedAmountCents !== undefined) dbPatch['refunded_amount_cents'] = patch.refundedAmountCents;
      if (patch.refundedAt !== undefined) dbPatch['refunded_at'] = patch.refundedAt;
      if (patch.verifiedAt !== undefined) dbPatch['verified_at'] = patch.verifiedAt;
      const { data, error } = await client
        .from('payments')
        .update(dbPatch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throwBillingDbError('updatePayment', error);
      return mapPaymentFromDb(data as DbPaymentRow);
    },

    async listInvoices(userId, limit = 100) {
      const client = getSupabaseAdminClient();
      let query = client
        .from('invoices')
        .select('*')
        .order('issued_at', { ascending: false })
        .limit(limit);
      if (userId) {
        query = query.eq('user_id', userId);
      }
      const { data, error } = await query;
      if (error) throwBillingDbError('listInvoices', error);
      return ((data ?? []) as DbInvoiceRow[]).map(mapInvoiceFromDb);
    },

    async getInvoiceById(id) {
      if (!isValidUuid(id)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('invoices')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throwBillingDbError('getInvoiceById', error);
      return data ? mapInvoiceFromDb(data as DbInvoiceRow) : null;
    },

    async getInvoiceByPaymentId(paymentId) {
      if (!isValidUuid(paymentId)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('invoices')
        .select('*')
        .eq('payment_id', paymentId)
        .maybeSingle();
      if (error) throwBillingDbError('getInvoiceByPaymentId', error);
      return data ? mapInvoiceFromDb(data as DbInvoiceRow) : null;
    },

    async countInvoices() {
      const client = getSupabaseAdminClient();
      const { count, error } = await client
        .from('invoices')
        .select('*', { count: 'exact', head: true });
      if (error) throwBillingDbError('countInvoices', error);
      return count ?? 0;
    },

    async insertInvoice(invoice) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('invoices')
        .insert({
          id: invoice.id,
          invoice_number: invoice.invoiceNumber,
          user_id: invoice.userId,
          user_email: invoice.userEmail,
          payment_id: invoice.paymentId,
          plan_id: invoice.planId,
          plan_name: invoice.planName,
          billing_cycle: invoice.billingCycle,
          amount_cents: invoice.amountCents,
          currency: invoice.currency,
          status: invoice.status,
          period_start: invoice.periodStart,
          period_end: invoice.periodEnd,
          issued_at: invoice.issuedAt,
        })
        .select('*')
        .single();
      if (error) throwBillingDbError('insertInvoice', error);
      return mapInvoiceFromDb(data as DbInvoiceRow);
    },

    async markInvoicesRefundedByPaymentId(paymentId) {
      if (!isValidUuid(paymentId)) return;
      const client = getSupabaseAdminClient();
      const { error } = await client
        .from('invoices')
        .update({ status: 'refunded' })
        .eq('payment_id', paymentId);
      if (error) throwBillingDbError('markInvoicesRefundedByPaymentId', error);
    },

    async listUsageRecords(userId, periodKey) {
      const client = getSupabaseAdminClient();
      let query = client
        .from('usage_records')
        .select('*')
        .order('period_key', { ascending: false });
      if (userId) query = query.eq('user_id', userId);
      if (periodKey) query = query.eq('period_key', periodKey);
      const { data, error } = await query;
      if (error) throwBillingDbError('listUsageRecords', error);
      return ((data ?? []) as DbUsageRow[]).map(mapUsageFromDb);
    },

    async getUsageRecord(userId, periodKey) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('usage_records')
        .select('*')
        .eq('user_id', userId)
        .eq('period_key', periodKey)
        .maybeSingle();
      if (error) throwBillingDbError('getUsageRecord', error);
      return data ? mapUsageFromDb(data as DbUsageRow) : null;
    },

    async insertOrGetUsageRecord(record) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('usage_records')
        .insert({
          id: record.id,
          user_id: record.userId,
          period_key: record.periodKey,
          ai_tokens: record.aiTokens,
          ai_generations: record.aiGenerations,
          ai_provider_usage: record.aiProviderUsage,
          cloud_execution_minutes: record.cloudExecutionMinutes,
          workspace_hours: record.workspaceHours,
          storage_mb: record.storageMb,
          deployments_count: record.deploymentsCount,
          project_count: record.projectCount,
          updated_at: record.updatedAt,
        })
        .select('*')
        .single();
      if (!error && data) {
        return mapUsageFromDb(data as DbUsageRow);
      }
      if (error?.code === '23505') {
        const existing = await this.getUsageRecord(record.userId, record.periodKey);
        if (existing) return existing;
      }
      throwBillingDbError('insertOrGetUsageRecord', error ?? { message: 'Insert failed' });
    },

    async updateUsageRecord(id, patch) {
      const client = getSupabaseAdminClient();
      const dbPatch: Record<string, unknown> = {};
      if (patch.aiTokens !== undefined) dbPatch['ai_tokens'] = patch.aiTokens;
      if (patch.aiGenerations !== undefined) dbPatch['ai_generations'] = patch.aiGenerations;
      if (patch.aiProviderUsage !== undefined) dbPatch['ai_provider_usage'] = patch.aiProviderUsage;
      if (patch.cloudExecutionMinutes !== undefined) {
        dbPatch['cloud_execution_minutes'] = patch.cloudExecutionMinutes;
      }
      if (patch.workspaceHours !== undefined) dbPatch['workspace_hours'] = patch.workspaceHours;
      if (patch.storageMb !== undefined) dbPatch['storage_mb'] = patch.storageMb;
      if (patch.deploymentsCount !== undefined) dbPatch['deployments_count'] = patch.deploymentsCount;
      if (patch.projectCount !== undefined) dbPatch['project_count'] = patch.projectCount;
      if (patch.updatedAt !== undefined) dbPatch['updated_at'] = patch.updatedAt;
      const { data, error } = await client
        .from('usage_records')
        .update(dbPatch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throwBillingDbError('updateUsageRecord', error);
      return mapUsageFromDb(data as DbUsageRow);
    },

    async getCreditBalance(userId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('credit_balances')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throwBillingDbError('getCreditBalance', error);
      return data ? mapCreditBalanceFromDb(data as DbCreditBalanceRow) : null;
    },

    async insertCreditBalanceIfMissing(record) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('credit_balances')
        .insert({
          user_id: record.userId,
          balance: record.balance,
          monthly_allowance: record.monthlyAllowance,
          period_key: record.periodKey,
          updated_at: record.updatedAt,
        })
        .select('*')
        .single();
      if (!error && data) {
        return { created: true, record: mapCreditBalanceFromDb(data as DbCreditBalanceRow) };
      }
      if (error?.code === '23505') {
        const existing = await this.getCreditBalance(record.userId);
        if (existing) return { created: false, record: existing };
      }
      throwBillingDbError('insertCreditBalanceIfMissing', error ?? { message: 'Insert failed' });
    },

    async upsertCreditBalance(record) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('credit_balances')
        .upsert(
          {
            user_id: record.userId,
            balance: record.balance,
            monthly_allowance: record.monthlyAllowance,
            period_key: record.periodKey,
            updated_at: record.updatedAt,
          },
          { onConflict: 'user_id' }
        )
        .select('*')
        .single();
      if (error) throwBillingDbError('upsertCreditBalance', error);
      return mapCreditBalanceFromDb(data as DbCreditBalanceRow);
    },

    async rolloverCreditBalanceIfPeriodMatches(userId, previousPeriodKey, nextRecord) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('credit_balances')
        .update({
          balance: nextRecord.balance,
          monthly_allowance: nextRecord.monthlyAllowance,
          period_key: nextRecord.periodKey,
          updated_at: nextRecord.updatedAt,
        })
        .eq('user_id', userId)
        .eq('period_key', previousPeriodKey)
        .select('*')
        .maybeSingle();
      if (error) throwBillingDbError('rolloverCreditBalanceIfPeriodMatches', error);
      if (data) {
        return { updated: true, record: mapCreditBalanceFromDb(data as DbCreditBalanceRow) };
      }
      const current = await this.getCreditBalance(userId);
      return { updated: false, record: current ?? nextRecord };
    },

    async conditionalDeductCredits(userId, amount, updatedAt) {
      const client = getSupabaseAdminClient();
      const current = await this.getCreditBalance(userId);
      if (!current || current.balance < amount) {
        return { deducted: false, record: current };
      }
      const nextBalance = current.balance - amount;
      // Guard against concurrent modification using expected balance & >= amount constraint
      const { data, error } = await client
        .from('credit_balances')
        .update({
          balance: nextBalance,
          updated_at: updatedAt,
        })
        .eq('user_id', userId)
        .eq('balance', current.balance)
        .gte('balance', amount)
        .select('*')
        .maybeSingle();
      if (error) throwBillingDbError('conditionalDeductCredits', error);
      if (data) {
        return { deducted: true, record: mapCreditBalanceFromDb(data as DbCreditBalanceRow) };
      }
      // Retry once if another concurrent request changed the balance
      const retryCurrent = await this.getCreditBalance(userId);
      if (!retryCurrent || retryCurrent.balance < amount) {
        return { deducted: false, record: retryCurrent };
      }
      const { data: retryData, error: retryErr } = await client
        .from('credit_balances')
        .update({
          balance: retryCurrent.balance - amount,
          updated_at: updatedAt,
        })
        .eq('user_id', userId)
        .eq('balance', retryCurrent.balance)
        .gte('balance', amount)
        .select('*')
        .maybeSingle();
      if (retryErr) throwBillingDbError('conditionalDeductCredits.retry', retryErr);
      return retryData
        ? { deducted: true, record: mapCreditBalanceFromDb(retryData as DbCreditBalanceRow) }
        : { deducted: false, record: retryCurrent };
    },

    async insertCreditTransaction(tx) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('credit_transactions')
        .insert({
          id: tx.id,
          user_id: tx.userId,
          delta: tx.delta,
          balance_after: tx.balanceAfter,
          kind: tx.kind,
          reference_id: tx.referenceId,
          description: tx.description,
          created_at: tx.createdAt,
        })
        .select('*')
        .single();
      if (error) throwBillingDbError('insertCreditTransaction', error);
      return mapCreditTxFromDb(data as DbCreditTxRow);
    },

    async listCreditTransactions(userId, limit = 50) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('credit_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throwBillingDbError('listCreditTransactions', error);
      return ((data ?? []) as DbCreditTxRow[]).map(mapCreditTxFromDb);
    },

    async getBillingEventByEventId(eventId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('billing_events')
        .select('*')
        .eq('event_id', eventId)
        .maybeSingle();
      if (error) throwBillingDbError('getBillingEventByEventId', error);
      return data ? mapBillingEventFromDb(data as DbBillingEventRow) : null;
    },

    async insertBillingEventIdempotent(evt) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('billing_events')
        .insert({
          id: evt.id,
          provider: evt.provider,
          event_id: evt.eventId,
          event_type: evt.eventType,
          user_id: evt.userId,
          payload: evt.payload,
          processed_at: evt.processedAt,
        })
        .select('*')
        .single();
      if (!error && data) {
        return { inserted: true, event: mapBillingEventFromDb(data as DbBillingEventRow) };
      }
      if (error?.code === '23505') {
        const existing = await this.getBillingEventByEventId(evt.eventId);
        if (existing) return { inserted: false, event: existing };
      }
      throwBillingDbError('insertBillingEventIdempotent', error ?? { message: 'Insert failed' });
    },
  };
}

// --- In-Memory / Local Fallback Repository (Used ONLY when Supabase DB is not configured) ---

function createLocalMemoryBillingRepository(): BillingRepository {
  return {
    isPersistentDb: false,

    async listPlans() {
      return getBillingState().subscriptionPlans;
    },

    async getPlanById(planId) {
      return getBillingState().subscriptionPlans.find((p) => p.id === planId) ?? null;
    },

    async updatePlan(planId, updated) {
      const state = getBillingState();
      const idx = state.subscriptionPlans.findIndex((p) => p.id === planId);
      if (idx === -1) {
        throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
      }
      state.subscriptionPlans[idx] = updated;
      commitBillingState();
      return updated;
    },

    async listAdminRoles() {
      return getBillingState().adminRoles;
    },

    async getAdminRole(userId) {
      return getBillingState().adminRoles.find((r) => r.userId === userId) ?? null;
    },

    async upsertAdminRole(record) {
      const state = getBillingState();
      const idx = state.adminRoles.findIndex((r) => r.userId === record.userId);
      if (idx === -1) {
        state.adminRoles.push(record);
      } else {
        state.adminRoles[idx] = record;
      }
      commitBillingState();
      return record;
    },

    async listSubscriptions(userId) {
      const list = getBillingState().userSubscriptions;
      const filtered = userId ? list.filter((s) => s.userId === userId) : list;
      return [...filtered].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    },

    async getActiveSubscription(userId) {
      return (
        getBillingState().userSubscriptions.find(
          (s) => s.userId === userId && (s.status === 'active' || s.status === 'trialing')
        ) ?? null
      );
    },

    async getSubscriptionById(id) {
      return getBillingState().userSubscriptions.find((s) => s.id === id) ?? null;
    },

    async insertSubscription(sub) {
      const state = getBillingState();
      state.userSubscriptions.unshift(sub);
      commitBillingState();
      return sub;
    },

    async cancelActiveSubscriptions(userId, canceledAt) {
      const state = getBillingState();
      for (const sub of state.userSubscriptions) {
        if (sub.userId === userId && sub.status === 'active') {
          sub.status = 'canceled';
          sub.canceledAt = canceledAt;
          sub.updatedAt = canceledAt;
        }
      }
      commitBillingState();
    },

    async updateSubscription(id, patch) {
      const state = getBillingState();
      const sub = state.userSubscriptions.find((s) => s.id === id);
      if (!sub) {
        throw Object.assign(new Error('Subscription not found.'), { status: 404 });
      }
      Object.assign(sub, patch);
      commitBillingState();
      return sub;
    },

    async listPayments(userId, limit = 100) {
      const list = getBillingState().payments;
      return (userId ? list.filter((p) => p.userId === userId) : list).slice(0, limit);
    },

    async getPaymentById(id) {
      return getBillingState().payments.find((p) => p.id === id) ?? null;
    },

    async findPaymentByOrderOrSession(provider, orderOrSessionId) {
      return (
        getBillingState().payments.find(
          (p) =>
            p.provider === provider &&
            (p.providerOrderOrSessionId === orderOrSessionId || p.id === orderOrSessionId)
        ) ?? null
      );
    },

    async findPaymentByProviderPaymentId(provider, providerPaymentId) {
      return (
        getBillingState().payments.find(
          (p) => p.provider === provider && p.providerPaymentId === providerPaymentId
        ) ?? null
      );
    },

    async insertPayment(payment) {
      const state = getBillingState();
      state.payments.unshift(payment);
      commitBillingState();
      return payment;
    },

    async updatePayment(id, patch) {
      const state = getBillingState();
      const payment = state.payments.find((p) => p.id === id);
      if (!payment) {
        throw Object.assign(new Error('Payment record not found.'), { status: 404 });
      }
      Object.assign(payment, patch);
      commitBillingState();
      return payment;
    },

    async listInvoices(userId, limit = 100) {
      const list = getBillingState().invoices;
      return (userId ? list.filter((inv) => inv.userId === userId) : list).slice(0, limit);
    },

    async getInvoiceById(id) {
      return getBillingState().invoices.find((i) => i.id === id) ?? null;
    },

    async getInvoiceByPaymentId(paymentId) {
      return getBillingState().invoices.find((i) => i.paymentId === paymentId) ?? null;
    },

    async countInvoices() {
      return getBillingState().invoices.length;
    },

    async insertInvoice(invoice) {
      const state = getBillingState();
      state.invoices.unshift(invoice);
      commitBillingState();
      return invoice;
    },

    async markInvoicesRefundedByPaymentId(paymentId) {
      const state = getBillingState();
      for (const inv of state.invoices) {
        if (inv.paymentId === paymentId) {
          inv.status = 'refunded';
        }
      }
      commitBillingState();
    },

    async listUsageRecords(userId, periodKey) {
      return getBillingState()
        .usageRecords.filter((u) => (!userId || u.userId === userId) && (!periodKey || u.periodKey === periodKey))
        .sort((a, b) => (a.periodKey < b.periodKey ? 1 : -1));
    },

    async getUsageRecord(userId, periodKey) {
      return (
        getBillingState().usageRecords.find(
          (u) => u.userId === userId && u.periodKey === periodKey
        ) ?? null
      );
    },

    async insertOrGetUsageRecord(record) {
      const state = getBillingState();
      const existing = state.usageRecords.find(
        (u) => u.userId === record.userId && u.periodKey === record.periodKey
      );
      if (existing) return existing;
      state.usageRecords.push(record);
      commitBillingState();
      return record;
    },

    async updateUsageRecord(id, patch) {
      const state = getBillingState();
      const rec = state.usageRecords.find((u) => u.id === id);
      if (!rec) {
        throw Object.assign(new Error('Usage record not found.'), { status: 404 });
      }
      Object.assign(rec, patch);
      commitBillingState();
      return rec;
    },

    async getCreditBalance(userId) {
      return getBillingState().creditBalances.find((c) => c.userId === userId) ?? null;
    },

    async insertCreditBalanceIfMissing(record) {
      const state = getBillingState();
      const existing = state.creditBalances.find((c) => c.userId === record.userId);
      if (existing) return { created: false, record: existing };
      state.creditBalances.push(record);
      commitBillingState();
      return { created: true, record };
    },

    async upsertCreditBalance(record) {
      const state = getBillingState();
      const idx = state.creditBalances.findIndex((c) => c.userId === record.userId);
      if (idx === -1) {
        state.creditBalances.push(record);
      } else {
        state.creditBalances[idx] = record;
      }
      commitBillingState();
      return record;
    },

    async rolloverCreditBalanceIfPeriodMatches(userId, previousPeriodKey, nextRecord) {
      const state = getBillingState();
      const existing = state.creditBalances.find((c) => c.userId === userId);
      if (!existing || existing.periodKey !== previousPeriodKey) {
        return { updated: false, record: existing ?? nextRecord };
      }
      Object.assign(existing, nextRecord);
      commitBillingState();
      return { updated: true, record: existing };
    },

    async conditionalDeductCredits(userId, amount, updatedAt) {
      const state = getBillingState();
      const existing = state.creditBalances.find((c) => c.userId === userId) ?? null;
      if (!existing || existing.balance < amount) {
        return { deducted: false, record: existing };
      }
      existing.balance -= amount;
      existing.updatedAt = updatedAt;
      commitBillingState();
      return { deducted: true, record: existing };
    },

    async insertCreditTransaction(tx) {
      const state = getBillingState();
      state.creditTransactions.unshift(tx);
      commitBillingState();
      return tx;
    },

    async listCreditTransactions(userId, limit = 50) {
      return getBillingState()
        .creditTransactions.filter((tx) => tx.userId === userId)
        .slice(0, limit);
    },

    async getBillingEventByEventId(eventId) {
      return getBillingState().billingEvents.find((e) => e.eventId === eventId) ?? null;
    },

    async insertBillingEventIdempotent(evt) {
      const state = getBillingState();
      const existing = state.billingEvents.find((e) => e.eventId === evt.eventId);
      if (existing) return { inserted: false, event: existing };
      state.billingEvents.unshift(evt);
      commitBillingState();
      return { inserted: true, event: evt };
    },
  };
}

const supabaseBillingRepo = createSupabaseBillingRepository();
const localBillingRepo = createLocalMemoryBillingRepository();

export function getBillingRepository(): BillingRepository {
  if (globalState.__pfBillingTestRepo) {
    return globalState.__pfBillingTestRepo;
  }
  return isBillingDbConfigured() ? supabaseBillingRepo : localBillingRepo;
}

export async function ensureUserBillingAccount(params: {
  userId: string;
  email: string;
  displayName?: string;
  emailConfirmed?: boolean;
  resolvedRole?: AdminRoleType;
}): Promise<AdminRoleRecord> {
  const repo = getBillingRepository();
  const userId = params.userId.trim();
  const email = params.email.trim().toLowerCase();
  const configuredAdmins = getConfiguredAdminEmails();
  const now = new Date().toISOString();
  const periodKey = getCurrentPeriodKey();

  const defaultRole: AdminRoleType =
    params.resolvedRole ??
    (params.emailConfirmed && configuredAdmins.has(email) ? 'admin' : 'user');

  const existingRole = await repo.getAdminRole(userId);
  let userRole: AdminRoleRecord;

  if (!existingRole) {
    userRole = await repo.upsertAdminRole({
      userId,
      email,
      displayName: params.displayName?.trim() || email.split('@')[0] || 'Developer',
      role: defaultRole,
      grantedBy: defaultRole !== 'user' ? 'system' : null,
      createdAt: now,
      updatedAt: now,
    });
  } else {
    const nextDisplayName = params.displayName?.trim() || existingRole.displayName;
    const nextRole = params.resolvedRole ?? existingRole.role;
    const changed =
      nextDisplayName !== existingRole.displayName ||
      email !== existingRole.email ||
      nextRole !== existingRole.role;

    if (changed) {
      userRole = await repo.upsertAdminRole({
        ...existingRole,
        email,
        displayName: nextDisplayName,
        role: nextRole,
        updatedAt: now,
      });
    } else {
      userRole = existingRole;
    }
  }

  const activeSub = await repo.getActiveSubscription(userRole.userId);
  if (!activeSub) {
    const plans = await repo.listPlans();
    const freePlan = plans.find((p) => p.id === 'free') ?? getDefaultPlans()[0];

    await repo.insertSubscription({
      id: crypto.randomUUID(),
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

    await repo.insertCreditBalanceIfMissing({
      userId: userRole.userId,
      balance: freePlan.monthlyAiCredits,
      monthlyAllowance: freePlan.monthlyAiCredits,
      periodKey,
      updatedAt: now,
    });
  }

  const existingUsage = await repo.getUsageRecord(userRole.userId, periodKey);
  if (!existingUsage) {
    await repo.insertOrGetUsageRecord({
      id: crypto.randomUUID(),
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
