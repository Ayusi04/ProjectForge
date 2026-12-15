import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Loader2,
  Minus,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  downgradeToFreeSubscription,
  fetchBillingOverview,
  fetchBillingPlans,
  formatCurrencyCents,
  initiatePlanCheckout,
  loadRazorpayScript,
  verifyClientPayment,
} from '../services/billingService';
import type {
  AppRoute,
  BillingCycle,
  PaymentProviderId,
  PaymentProviderReadiness,
  PlanId,
  SubscriptionPlan,
  UserSubscription,
} from '../types';

interface PricingPageProps {
  isAuthenticated?: boolean;
  onNavigate: (route: AppRoute) => void;
  onPlanUpdated?: (planName: string) => void;
}

const PUBLIC_FALLBACK_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    tier: 'FREE',
    name: 'Free',
    tagline: 'Launch your first AI-generated apps with Gemini scaffolding and browser preview.',
    monthlyPriceCents: 0,
    yearlyPriceCents: 0,
    currency: 'USD',
    monthlyAiCredits: 100,
    maxProjects: 3,
    allowedAiProviders: ['gemini'],
    allowedAiModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    cloudExecutionMinutes: 30,
    storageLimitMb: 250,
    maxDeploymentsPerMonth: 5,
    githubIntegration: true,
    customDomains: false,
    priorityProcessing: false,
    teamCollaboration: false,
    advancedPermissions: false,
    customInfrastructure: false,
    prioritySupport: false,
    isCustomPricing: false,
    isActive: true,
    updatedAt: '',
  },
  {
    id: 'starter',
    tier: 'STARTER',
    name: 'Starter',
    tagline: 'Ideal for solo founders shipping fast with multi-model AI and extended sandbox time.',
    monthlyPriceCents: 1900,
    yearlyPriceCents: 18240,
    currency: 'USD',
    monthlyAiCredits: 1000,
    maxProjects: 15,
    allowedAiProviders: ['gemini', 'openai'],
    allowedAiModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gpt-4.1-mini'],
    cloudExecutionMinutes: 300,
    storageLimitMb: 2048,
    maxDeploymentsPerMonth: 50,
    githubIntegration: true,
    customDomains: true,
    priorityProcessing: false,
    teamCollaboration: false,
    advancedPermissions: false,
    customInfrastructure: false,
    prioritySupport: false,
    isCustomPricing: false,
    isActive: true,
    updatedAt: '',
  },
  {
    id: 'pro',
    tier: 'PRO',
    name: 'Pro',
    tagline: 'Full multi-provider AI orchestration, priority builds, custom domains & high-volume sandboxes.',
    monthlyPriceCents: 4900,
    yearlyPriceCents: 47040,
    currency: 'USD',
    monthlyAiCredits: 5000,
    maxProjects: 100,
    allowedAiProviders: ['gemini', 'openai', 'anthropic'],
    allowedAiModels: ['*'],
    cloudExecutionMinutes: 1500,
    storageLimitMb: 20480,
    maxDeploymentsPerMonth: 250,
    githubIntegration: true,
    customDomains: true,
    priorityProcessing: true,
    teamCollaboration: true,
    advancedPermissions: false,
    customInfrastructure: false,
    prioritySupport: false,
    isCustomPricing: false,
    isActive: true,
    updatedAt: '',
  },
  {
    id: 'enterprise',
    tier: 'ENTERPRISE',
    name: 'Enterprise',
    tagline: 'Custom usage limits, dedicated cloud infrastructure, team RBAC, and priority SLA support.',
    monthlyPriceCents: 19900,
    yearlyPriceCents: 191040,
    currency: 'USD',
    monthlyAiCredits: 50000,
    maxProjects: 1000,
    allowedAiProviders: ['gemini', 'openai', 'anthropic'],
    allowedAiModels: ['*'],
    cloudExecutionMinutes: 10000,
    storageLimitMb: 102400,
    maxDeploymentsPerMonth: 2000,
    githubIntegration: true,
    customDomains: true,
    priorityProcessing: true,
    teamCollaboration: true,
    advancedPermissions: true,
    customInfrastructure: true,
    prioritySupport: true,
    isCustomPricing: true,
    isActive: true,
    updatedAt: '',
  },
];

const BILLING_FAQ = [
  {
    q: 'How do AI credits and monthly usage quotas work?',
    a: 'Each subscription tier includes a monthly AI credit allowance, project limit, cloud execution minute quota, storage cap, and monthly deployment limit. Credits reset at the start of every billing period.',
  },
  {
    q: 'What happens if Stripe or Razorpay keys are not configured yet?',
    a: 'Free workspaces and local development never require payment keys. If you attempt a paid upgrade while payment secrets are missing, ProjectForge shows a clear configuration status instead of simulating a payment.',
  },
  {
    q: 'When does a subscription upgrade take effect?',
    a: 'Upgrades only activate after the backend verifies the checkout session, Razorpay signature, or signed provider webhook event—never from client state alone.',
  },
  {
    q: 'Can I cancel or downgrade back to the Free tier?',
    a: 'Yes. You can cancel a paid subscription at the end of your current billing period or downgrade directly to the Free tier from the Billing Dashboard.',
  },
];

export function PricingPage({
  isAuthenticated = true,
  onNavigate,
  onPlanUpdated,
}: PricingPageProps) {
  const [plans, setPlans] = useState<SubscriptionPlan[]>(isAuthenticated ? [] : PUBLIC_FALLBACK_PLANS);
  const [providers, setProviders] = useState<PaymentProviderReadiness[]>([]);
  const [currentSub, setCurrentSub] = useState<UserSubscription | null>(null);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedProvider, setSelectedProvider] = useState<PaymentProviderId>('stripe');
  const [loading, setLoading] = useState(isAuthenticated);
  const [busyPlanId, setBusyPlanId] = useState<PlanId | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error' | 'config';
    title: string;
    message: string;
    missingEnvVars?: string[];
  } | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const loadData = useCallback(async () => {
    if (!isAuthenticated) {
      setPlans(PUBLIC_FALLBACK_PLANS);
      setLoading(false);
      return;
    }

    setLoading(true);
    const [plansRes, overviewRes] = await Promise.all([
      fetchBillingPlans(),
      fetchBillingOverview(),
    ]);
    setLoading(false);

    if (plansRes.ok && plansRes.data) {
      setPlans(plansRes.data.plans);
      setProviders(plansRes.data.paymentProviders);
      const configuredProvider = plansRes.data.paymentProviders.find((p) => p.configured);
      if (configuredProvider) {
        setSelectedProvider(configuredProvider.id);
      }
    } else {
      setPlans(PUBLIC_FALLBACK_PLANS);
    }

    if (overviewRes.ok && overviewRes.data) {
      setCurrentSub(overviewRes.data.subscription);
      onPlanUpdated?.(overviewRes.data.plan.name);
    }
  }, [isAuthenticated, onPlanUpdated]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activePlanId: PlanId | null = !isAuthenticated
    ? null
    : currentSub && currentSub.status === 'active'
      ? currentSub.planId
      : 'free';

  const selectedProviderInfo = providers.find((p) => p.id === selectedProvider);
  const anyPaymentConfigured = providers.some((p) => p.configured);

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    setNotice(null);

    if (!isAuthenticated) {
      onNavigate({ name: 'login' });
      return;
    }

    if (plan.id === activePlanId && currentSub?.billingCycle === billingCycle) {
      return;
    }

    if (plan.id === 'free') {
      setBusyPlanId('free');
      const res = await downgradeToFreeSubscription();
      setBusyPlanId(null);
      if (!res.ok) {
        setNotice({
          type: 'error',
          title: 'Downgrade Failed',
          message: res.error || 'Could not switch subscription to Free.',
        });
        return;
      }
      setNotice({
        type: 'success',
        title: 'Switched to Free Tier',
        message: 'Your subscription is now on the Free plan.',
      });
      await loadData();
      return;
    }

    if (plan.isCustomPricing) {
      setNotice({
        type: 'config',
        title: 'Enterprise Custom Agreement',
        message:
          'Enterprise plans support custom usage limits, dedicated infrastructure, and team RBAC. An administrator can also provision or adjust plan limits from the Admin Dashboard.',
      });
      return;
    }

    setBusyPlanId(plan.id);
    const res = await initiatePlanCheckout({
      planId: plan.id,
      billingCycle,
      provider: selectedProvider,
    });

    if (!res.ok || !res.data) {
      setBusyPlanId(null);
      if (res.code === 'PAYMENT_PROVIDER_NOT_CONFIGURED') {
        setNotice({
          type: 'config',
          title: 'Payment Provider Not Configured',
          message:
            res.error ||
            `${selectedProvider === 'stripe' ? 'Stripe' : 'Razorpay'} server credentials are not configured yet.`,
          missingEnvVars: res.missingEnvVars,
        });
      } else {
        setNotice({
          type: 'error',
          title: 'Checkout Error',
          message: res.error || 'Failed to initiate payment checkout.',
        });
      }
      return;
    }

    const checkout = res.data.checkout;

    if (checkout.provider === 'stripe' && checkout.checkoutUrl) {
      window.location.href = checkout.checkoutUrl;
      return;
    }

    if (checkout.provider === 'razorpay' && checkout.orderId && checkout.razorpayKeyId) {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        setBusyPlanId(null);
        setNotice({
          type: 'error',
          title: 'Razorpay Checkout Unavailable',
          message: 'Unable to load Razorpay Checkout script in this browser.',
        });
        return;
      }

      const RazorpayCtor = (
        window as unknown as {
          Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
        }
      ).Razorpay;

      const rzp = new RazorpayCtor({
        key: checkout.razorpayKeyId,
        amount: checkout.amountCents,
        currency: checkout.currency,
        name: 'ProjectForge AI',
        description: `${plan.name} (${billingCycle})`,
        order_id: checkout.orderId,
        handler: async (paymentResp: Record<string, string>) => {
          const verifyRes = await verifyClientPayment({
            provider: 'razorpay',
            orderOrSessionId: checkout.orderId!,
            payload: paymentResp,
          });
          setBusyPlanId(null);
          if (!verifyRes.ok || !verifyRes.data?.verified) {
            setNotice({
              type: 'error',
              title: 'Payment Verification Failed',
              message:
                verifyRes.data?.reason ||
                verifyRes.error ||
                'Server signature verification failed.',
            });
            return;
          }
          setNotice({
            type: 'success',
            title: `Upgraded to ${plan.name}`,
            message: `Payment verified and invoice ${
              verifyRes.data.invoice?.invoiceNumber ?? ''
            } issued.`,
          });
          await loadData();
        },
        modal: {
          ondismiss: () => setBusyPlanId(null),
        },
      });
      rzp.open();
      return;
    }

    setBusyPlanId(null);
  };

  const renderBoolCell = (enabled: boolean) =>
    enabled ? (
      <Check className="w-4 h-4 text-[#42B9FF] mx-auto" aria-label="Included" />
    ) : (
      <Minus className="w-4 h-4 text-slate-600 mx-auto" aria-label="Not included" />
    );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="max-w-7xl mx-auto space-y-10"
    >
      {/* Header & Billing Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#8257FF]/15 border border-[#8257FF]/35 text-xs font-medium text-[#42B9FF] mb-3 shadow-[0_0_16px_rgba(130,87,255,0.2)]">
            <Sparkles className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
            <span>Plans &amp; Usage Quotas</span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white">
            Transparent SaaS Pricing for AI Builders
          </h1>
          <p className="text-sm text-[#B6A8D9] mt-2 leading-relaxed">
            Start free with Gemini scaffolding and browser live preview. Upgrade when you need
            multi-provider AI models, extended cloud sandboxes, custom domains, or team RBAC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Monthly / Yearly Toggle */}
          <div
            role="group"
            aria-label="Billing cycle"
            className="inline-flex items-center p-1 rounded-xl bg-[#17102B]/90 border border-white/10"
          >
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`relative px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                billingCycle === 'monthly' ? 'text-white' : 'text-[#B6A8D9] hover:text-slate-200'
              }`}
            >
              {billingCycle === 'monthly' && (
                <motion.span
                  layoutId="pricingCyclePill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8257FF]/30 to-[#42B9FF]/20 border border-[#8257FF]/45"
                />
              )}
              <span className="relative z-10">Monthly</span>
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`relative inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                billingCycle === 'yearly' ? 'text-white' : 'text-[#B6A8D9] hover:text-slate-200'
              }`}
            >
              {billingCycle === 'yearly' && (
                <motion.span
                  layoutId="pricingCyclePill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8257FF]/30 to-[#42B9FF]/20 border border-[#8257FF]/45"
                />
              )}
              <span className="relative z-10">Yearly</span>
              <span className="relative z-10 px-1.5 py-0.5 text-[10px] rounded bg-[#42B9FF]/15 text-[#42B9FF] border border-[#42B9FF]/30">
                Save ~20%
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate({ name: 'billing' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 rounded-xl bg-[#211638] border border-white/10 hover:border-[#8257FF]/45 hover:text-white transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
            <span>Billing Dashboard</span>
          </button>
        </div>
      </div>

      {/* Payment Gateway Selector & Configuration Status */}
      <div className="p-4 rounded-2xl card-glass-purple flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {anyPaymentConfigured ? (
            <ShieldCheck className="w-4 h-4 text-[#42B9FF] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="text-xs space-y-0.5">
            <div className="font-medium text-white">
              {anyPaymentConfigured
                ? 'Verified Checkout Ready'
                : 'Payment Provider Not Configured'}
            </div>
            <p className="text-[#B6A8D9]">
              {anyPaymentConfigured
                ? 'Choose Stripe or Razorpay for server-verified subscription checkout.'
                : 'Stripe and Razorpay keys are optional during development. Add provider secrets on the server to process real upgrades.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {providers.map((prov) => (
            <button
              key={prov.id}
              type="button"
              onClick={() => setSelectedProvider(prov.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-xl border transition-colors ${
                selectedProvider === prov.id
                  ? 'bg-[#8257FF]/15 border-[#8257FF]/50 text-white'
                  : 'bg-[#080817] border-white/10 text-[#B6A8D9] hover:text-slate-200'
              }`}
            >
              <span>{prov.name}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  prov.configured
                    ? 'bg-[#42B9FF]/15 text-[#42B9FF]'
                    : 'bg-white/10 text-[#B6A8D9]'
                }`}
              >
                {prov.configured ? 'Ready' : 'Not Configured'}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => onNavigate({ name: 'integrations' })}
            className="text-xs text-[#42B9FF] hover:text-sky-300 px-2 py-1 font-medium"
          >
            Setup Guide
          </button>
        </div>
      </div>

      {/* Notices */}
      {notice && (
        <div
          className={`p-4 rounded-2xl border text-xs space-y-2 ${
            notice.type === 'success'
              ? 'bg-[#42B9FF]/10 border-[#42B9FF]/30 text-sky-100'
              : notice.type === 'config'
                ? 'bg-[#8257FF]/15 border-[#8257FF]/35 text-[#DDD6FE]'
                : 'bg-[#211638] border-[#C4B5FD]/40 text-[#DDD6FE]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#42B9FF] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0" />
              )}
              <span>{notice.title}</span>
            </div>
            {notice.type === 'config' && (
              <button
                type="button"
                onClick={() => onNavigate({ name: 'integrations' })}
                className="underline hover:text-white font-medium"
              >
                Open Integrations
              </button>
            )}
          </div>
          <p className="opacity-90 leading-relaxed">{notice.message}</p>
          {notice.missingEnvVars && notice.missingEnvVars.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="text-[11px] opacity-80">Missing server secrets:</span>
              {notice.missingEnvVars.map((envName) => (
                <code
                  key={envName}
                  className="px-1.5 py-0.5 rounded bg-[#080817] border border-[#8257FF]/35 font-mono text-[11px]"
                >
                  {envName}
                </code>
              ))}
            </div>
          )}
          {notice.type === 'config' && selectedProviderInfo && !selectedProviderInfo.configured && (
            <ul className="list-disc list-inside space-y-0.5 text-[11px] opacity-85 pt-1">
              {selectedProviderInfo.setupInstructions.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 4 Pricing Cards */}
      {loading && plans.length === 0 ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#B6A8D9]">
          <Loader2 className="w-4 h-4 animate-spin text-[#8257FF]" />
          <span>Loading subscription plans...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {plans.map((plan) => {
            const isCurrent = plan.id === activePlanId;
            const isPro = plan.id === 'pro';
            const displayCents =
              billingCycle === 'yearly'
                ? Math.round(plan.yearlyPriceCents / 12)
                : plan.monthlyPriceCents;
            const totalCents =
              billingCycle === 'yearly' ? plan.yearlyPriceCents : plan.monthlyPriceCents;
            const isBusy = busyPlanId === plan.id;

            return (
              <motion.div
                key={plan.id}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.2 }}
                className={`p-6 rounded-2xl flex flex-col justify-between gap-6 transition-all border ${
                  isPro
                    ? 'border-[#8257FF]/70 shadow-[0_0_40px_rgba(130,87,255,0.24)] bg-gradient-to-b from-[#211638]/95 via-[#17102B]/95 to-[#080817]/95'
                    : isCurrent
                      ? 'card-glass-purple border-[#42B9FF]/60'
                      : 'card-glass-purple hover:border-[#8257FF]/45'
                }`}
              >
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#B6A8D9]">
                        {plan.tier}
                      </span>
                      <h2 className="font-display text-xl font-semibold text-white mt-0.5">
                        {plan.name}
                      </h2>
                    </div>
                    {isCurrent ? (
                      <span className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-[#42B9FF]/15 text-[#42B9FF] border border-[#42B9FF]/30 shrink-0">
                        Current Plan
                      </span>
                    ) : isPro ? (
                      <span className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-gradient-to-r from-[#8257FF]/25 to-[#42B9FF]/25 text-[#42B9FF] border border-[#8257FF]/40 shrink-0 shadow-sm">
                        Most Popular
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs text-[#B6A8D9] leading-relaxed min-h-[36px]">
                    {plan.tagline}
                  </p>

                  <div className="pb-5 border-b border-white/10">
                    {plan.isCustomPricing ? (
                      <div>
                        <div className="font-display text-3xl font-bold text-white">
                          Custom
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          Starting {formatCurrencyCents(displayCents, plan.currency)}/mo equiv.
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-display text-3xl font-bold text-white tabular-nums">
                            {formatCurrencyCents(displayCents, plan.currency)}
                          </span>
                          <span className="text-xs text-slate-500">/ month</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {plan.monthlyPriceCents === 0
                            ? 'No credit card required'
                            : billingCycle === 'yearly'
                              ? `Billed ${formatCurrencyCents(totalCents, plan.currency)} yearly`
                              : 'Billed monthly'}
                        </div>
                      </div>
                    )}
                  </div>

                  <ul className="space-y-2.5 text-xs text-slate-200">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      <span>
                        <strong className="text-white tabular-nums">
                          {plan.monthlyAiCredits.toLocaleString()}
                        </strong>{' '}
                        AI credits / mo
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      <span>
                        Up to <strong className="text-white">{plan.maxProjects}</strong> projects
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      <span>
                        <strong className="text-white">{plan.cloudExecutionMinutes}</strong>{' '}
                        cloud sandbox min / mo
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      <span>
                        <strong className="text-white">
                          {plan.storageLimitMb >= 1024
                            ? `${(plan.storageLimitMb / 1024).toFixed(0)} GB`
                            : `${plan.storageLimitMb} MB`}
                        </strong>{' '}
                        workspace storage
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      <span>
                        AI: {plan.allowedAiProviders.map((p) => p.toUpperCase()).join(', ')}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {plan.githubIntegration ? (
                        <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      )}
                      <span className={plan.githubIntegration ? '' : 'text-slate-500'}>
                        GitHub two-way repository sync
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {plan.customDomains ? (
                        <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      )}
                      <span className={plan.customDomains ? '' : 'text-slate-500'}>
                        Custom domains &amp; priority builds
                      </span>
                    </li>
                    {plan.teamCollaboration && (
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" />
                        <span>Team collaboration, RBAC &amp; dedicated infra</span>
                      </li>
                    )}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={
                    isBusy || (isCurrent && (plan.id === 'free' || currentSub?.billingCycle === billingCycle))
                  }
                  onClick={() => void handleSelectPlan(plan)}
                  className={`w-full py-2.5 px-4 text-xs font-medium rounded-xl inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 ${
                    isCurrent && (plan.id === 'free' || currentSub?.billingCycle === billingCycle)
                      ? 'bg-[#080817] border border-[#42B9FF]/40 text-[#42B9FF] cursor-default'
                      : isPro
                        ? 'btn-purple-gradient text-white shadow-[0_0_24px_rgba(130,87,255,0.35)]'
                        : 'text-slate-100 bg-[#080817] border border-white/15 hover:border-[#8257FF]/55 hover:bg-[#8257FF]/10'
                  }`}
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : isCurrent && (plan.id === 'free' || currentSub?.billingCycle === billingCycle) ? (
                    <span>Current Active Plan</span>
                  ) : plan.id === 'free' ? (
                    <span>Switch to Free</span>
                  ) : plan.isCustomPricing ? (
                    <span>Request Enterprise Setup</span>
                  ) : (
                    <>
                      <span>
                        Upgrade with {selectedProvider === 'stripe' ? 'Stripe' : 'Razorpay'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </>
                  )}
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Feature Comparison Table */}
      {plans.length > 0 && (
        <section
          aria-label="Subscription comparison table"
          className="rounded-2xl card-glass-purple overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-white/10">
            <h2 className="font-display text-base font-semibold text-white">
              Detailed Tier &amp; Quota Comparison
            </h2>
            <p className="text-xs text-[#B6A8D9] mt-0.5">
              All plan limits update dynamically when modified in the Admin Dashboard.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-white/10 bg-[#17102B]/85 text-[#B6A8D9]">
                  <th className="py-3 px-6 font-medium">Capability / Quota</th>
                  {plans.map((p) => (
                    <th key={p.id} className="py-3 px-4 font-medium text-center text-slate-200">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-slate-300">
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Monthly AI Credits</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center tabular-nums">
                      {p.monthlyAiCredits.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Max Active Projects</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center tabular-nums">
                      {p.maxProjects.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">AI Providers</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center">
                      {p.allowedAiProviders.join(', ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Cloud Execution / Month</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center tabular-nums">
                      {p.cloudExecutionMinutes.toLocaleString()} min
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Storage Quota</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center tabular-nums">
                      {p.storageLimitMb >= 1024
                        ? `${(p.storageLimitMb / 1024).toFixed(0)} GB`
                        : `${p.storageLimitMb} MB`}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Deployments / Month</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center tabular-nums">
                      {p.maxDeploymentsPerMonth.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">GitHub Integration</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center">
                      {renderBoolCell(p.githubIntegration)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Custom Domains</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center">
                      {renderBoolCell(p.customDomains)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Priority Processing</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center">
                      {renderBoolCell(p.priorityProcessing)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">Team Collaboration &amp; RBAC</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center">
                      {renderBoolCell(p.teamCollaboration && p.advancedPermissions)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-200">
                    Custom Infrastructure &amp; Priority Support
                  </td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-center">
                      {renderBoolCell(p.customInfrastructure && p.prioritySupport)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* FAQ */}
      <section className="rounded-2xl card-glass-purple p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-white">
          Billing &amp; Subscription FAQ
        </h2>
        <div className="divide-y divide-white/[0.06]">
          {BILLING_FAQ.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full py-3.5 flex items-center justify-between gap-4 text-left text-xs font-medium text-slate-200 hover:text-white"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#B6A8D9] transition-transform ${
                      isOpen ? 'rotate-180 text-[#42B9FF]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-3.5 text-xs text-[#B6A8D9] leading-relaxed">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </motion.div>
  );
}
