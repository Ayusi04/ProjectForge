import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Coins,
  CreditCard,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import {
  cancelUserSubscription,
  downgradeToFreeSubscription,
  fetchBillingOverview,
  formatCurrencyCents,
  renewUserSubscription,
  verifyClientPayment,
} from '../services/billingService';
import type { AppRoute, BillingOverviewResponse, InvoiceRecord } from '../types';

interface BillingDashboardPageProps {
  onNavigate: (route: AppRoute) => void;
  onPlanUpdated?: (planName: string) => void;
}

function MeterBar({
  label,
  valueLabel,
  percent,
}: {
  label: string;
  valueLabel: string;
  percent: number;
}) {
  const clamped = Math.min(100, Math.max(0, percent));
  const barColor =
    clamped >= 100
      ? 'bg-rose-500'
      : clamped >= 80
        ? 'bg-amber-500'
        : 'bg-gradient-to-r from-[#8B5CF6] to-[#38BDF8]';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className="font-mono text-slate-400 tabular-nums">{valueLabel}</span>
      </div>
      <div className="h-2 rounded-full bg-[#080B14] border border-white/10 overflow-hidden">
        <div className={`h-full transition-all ${barColor}`} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export function BillingDashboardPage({
  onNavigate,
  onPlanUpdated,
}: BillingDashboardPageProps) {
  const [overview, setOverview] = useState<BillingOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [activeTab, setActiveTab] = useState<
    'usage' | 'payments' | 'invoices' | 'credits' | 'subscriptions'
  >('usage');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    const res = await fetchBillingOverview();
    setLoading(false);
    if (!res.ok || !res.data) {
      setNotice({ type: 'error', text: res.error || 'Failed to load billing overview.' });
      return;
    }
    setOverview(res.data);
    onPlanUpdated?.(res.data.plan.name);
  }, [onPlanUpdated]);

  useEffect(() => {
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      const stripeSessionId = params.get('stripe_session_id');
      if (stripeSessionId) {
        window.location.hash = '#/billing';
        setActionBusy('verify');
        verifyClientPayment({
          provider: 'stripe',
          orderOrSessionId: stripeSessionId,
          payload: { sessionId: stripeSessionId },
        })
          .then((res) => {
            if (res.ok && res.data?.verified) {
              setNotice({
                type: 'success',
                text: `Stripe payment verified! Invoice ${
                  res.data.invoice?.invoiceNumber ?? ''
                } has been issued.`,
              });
            } else {
              setNotice({
                type: 'error',
                text: res.data?.reason || res.error || 'Stripe payment verification failed.',
              });
            }
          })
          .finally(() => {
            setActionBusy(null);
            void loadOverview();
          });
        return;
      }
    }
    void loadOverview();
  }, [loadOverview]);

  const handleCancel = async (immediate: boolean) => {
    setActionBusy('cancel');
    setNotice(null);
    const res = await cancelUserSubscription(immediate);
    setActionBusy(null);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Unable to cancel subscription.' });
      return;
    }
    setNotice({
      type: 'success',
      text: immediate
        ? 'Subscription canceled immediately.'
        : 'Subscription set to cancel at the end of the current billing period.',
    });
    await loadOverview();
  };

  const handleRenew = async () => {
    setActionBusy('renew');
    setNotice(null);
    const res = await renewUserSubscription();
    setActionBusy(null);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Unable to renew subscription.' });
      return;
    }
    setNotice({ type: 'success', text: 'Subscription auto-renewal restored.' });
    await loadOverview();
  };

  const handleDowngradeFree = async () => {
    setActionBusy('downgrade');
    setNotice(null);
    const res = await downgradeToFreeSubscription();
    setActionBusy(null);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Unable to downgrade to Free tier.' });
      return;
    }
    setNotice({ type: 'success', text: 'Switched subscription back to the Free tier.' });
    await loadOverview();
  };

  if (loading && !overview) {
    return (
      <div className="max-w-6xl mx-auto py-16 flex items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#8B5CF6]" />
        <span>Loading subscription, credit balance, and usage telemetry...</span>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="max-w-6xl mx-auto p-6 rounded-2xl card-glass-purple border-rose-500/30 text-sm text-rose-200">
        {notice?.text || 'Billing overview unavailable.'}
      </div>
    );
  }

  const { subscription, plan, credits, usage, percentages, warnings } = overview;
  const isPaidActive = plan.id !== 'free' && subscription.status === 'active';
  const providerEntries = Object.entries(usage.aiProviderUsage || {});

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="max-w-6xl mx-auto space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Billing &amp; Usage Metering
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage your subscription for <span className="text-slate-200">{overview.user.email}</span>,
            monitor AI credit consumption, and download verified invoices.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 rounded-xl bg-[#101525] border border-white/10 hover:border-[#8B5CF6]/45 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#38BDF8] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'pricing' })}
            className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-xl"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Compare Plans &amp; Upgrade</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 80% / 100% Quota Warnings */}
      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((w) => (
            <div
              key={w.metric}
              className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
                w.level === 'exceeded'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  <strong className="uppercase">{w.level}:</strong> {w.message} ({w.percent}%)
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'pricing' })}
                className="px-2.5 py-1 rounded-lg bg-[#080B14] border border-current text-[11px] font-medium hover:opacity-90"
              >
                Upgrade Plan
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Top Cards: Current Subscription + Credit Balance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Subscription Card */}
        <section className="lg:col-span-2 p-6 rounded-2xl card-glass-purple flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
                  Current Plan
                </span>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                    subscription.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {subscription.status}
                </span>
                {subscription.cancelAtPeriodEnd && (
                  <span className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                    Cancels at Period End
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl font-semibold text-white mt-1">
                {plan.name}{' '}
                <span className="text-sm font-normal text-slate-400">
                  ({subscription.billingCycle})
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">{plan.tagline}</p>
            </div>

            <div className="text-right">
              <div className="font-display text-2xl font-bold text-white tabular-nums">
                {plan.id === 'free'
                  ? '$0'
                  : formatCurrencyCents(
                      subscription.billingCycle === 'yearly'
                        ? plan.yearlyPriceCents
                        : plan.monthlyPriceCents,
                      plan.currency
                    )}
              </div>
              <div className="text-[11px] text-slate-500">
                per {subscription.billingCycle === 'yearly' ? 'year' : 'month'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#080B14]/85 border border-white/10 text-xs">
            <div>
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#38BDF8]" />
                <span>Billing Period</span>
              </div>
              <div className="font-mono text-slate-200 mt-0.5">{usage.periodKey}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Next Renewal / End</div>
              <div className="font-mono text-slate-200 mt-0.5">
                {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Payment Source</div>
              <div className="font-mono text-slate-200 mt-0.5 capitalize">
                {subscription.provider === 'internal' ? 'Free Tier (No Card)' : subscription.provider}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate({ name: 'pricing' })}
              className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-xl"
            >
              <span>{plan.id === 'free' ? 'Upgrade Plan' : 'Change Plan'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

            {isPaidActive && !subscription.cancelAtPeriodEnd && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleCancel(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-300 rounded-xl border border-white/10 hover:bg-white/5 disabled:opacity-50"
              >
                {actionBusy === 'cancel' ? 'Updating...' : 'Cancel at Period End'}
              </button>
            )}

            {plan.id !== 'free' &&
              (subscription.cancelAtPeriodEnd || subscription.status === 'canceled') && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => void handleRenew()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-300 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Renew Subscription</span>
                </button>
              )}

            {plan.id !== 'free' && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleDowngradeFree()}
                className="px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-white rounded-xl border border-white/10 hover:bg-white/5 disabled:opacity-50"
              >
                Downgrade to Free
              </button>
            )}
          </div>
        </section>

        {/* Credits Card */}
        <section className="p-6 rounded-2xl card-glass-purple flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">AI Credits Remaining</span>
              <Coins className="w-4 h-4 text-[#8B5CF6]" aria-hidden="true" />
            </div>
            <div className="font-display text-3xl font-bold text-white tabular-nums">
              {credits.balance.toLocaleString()}
            </div>
            <div className="text-xs text-slate-400">
              of {credits.monthlyAllowance.toLocaleString()} monthly allowance ({credits.periodKey})
            </div>
          </div>

          <MeterBar
            label="Credit Utilization"
            valueLabel={`${percentages.credits}% used`}
            percent={percentages.credits}
          />

          <div className="p-3 rounded-xl bg-[#080B14]/85 border border-white/10 text-[11px] text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>AI Generations ({usage.periodKey})</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {usage.aiGenerations.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span>AI Tokens Processed</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {usage.aiTokens.toLocaleString()}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#101525]/85 border border-white/10">
        {(
          [
            { id: 'usage', label: 'Usage Metering' },
            { id: 'payments', label: `Payments (${overview.payments.length})` },
            { id: 'invoices', label: `Invoices (${overview.invoices.length})` },
            { id: 'credits', label: `Credit Ledger (${overview.creditHistory.length})` },
            { id: 'subscriptions', label: `Subscription History (${overview.subscriptionHistory.length})` },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative px-3.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="billingTabPill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8B5CF6]/25 to-[#38BDF8]/15 border border-[#8B5CF6]/40"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Usage Metering */}
      {activeTab === 'usage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl card-glass-purple space-y-5">
            <h2 className="font-display text-base font-semibold text-white">
              Monthly Resource Quotas ({usage.periodKey})
            </h2>
            <div className="space-y-4">
              <MeterBar
                label="Active Projects"
                valueLabel={`${usage.projectCount} / ${plan.maxProjects}`}
                percent={percentages.projects}
              />
              <MeterBar
                label="Cloud Execution Minutes"
                valueLabel={`${usage.cloudExecutionMinutes} / ${plan.cloudExecutionMinutes} min`}
                percent={percentages.cloud}
              />
              <MeterBar
                label="Workspace Storage"
                valueLabel={`${usage.storageMb} / ${plan.storageLimitMb} MB`}
                percent={percentages.storage}
              />
              <MeterBar
                label="Monthly Deployments"
                valueLabel={`${usage.deploymentsCount} / ${plan.maxDeploymentsPerMonth}`}
                percent={percentages.deployments}
              />
            </div>
          </div>

          <div className="p-6 rounded-2xl card-glass-purple space-y-5">
            <h2 className="font-display text-base font-semibold text-white">
              AI Provider Consumption Breakdown
            </h2>
            {providerEntries.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                No AI generation runs metered yet for {usage.periodKey}. Prompts run in the AI Builder
                automatically record real token &amp; provider metrics here.
              </p>
            ) : (
              <div className="space-y-3">
                {providerEntries.map(([provider, stats]) => (
                  <div
                    key={provider}
                    className="p-3.5 rounded-xl bg-[#080B14]/85 border border-white/10 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-100 uppercase">{provider}</div>
                      <div className="text-[11px] text-slate-500">
                        {stats.generations} generation{stats.generations === 1 ? '' : 's'}
                      </div>
                    </div>
                    <div className="font-mono text-slate-200 tabular-nums">
                      {stats.tokens.toLocaleString()} tokens
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-white/10">
              <h3 className="text-xs font-medium text-slate-300 mb-2">Monthly Usage History</h3>
              <div className="space-y-1.5">
                {overview.usageHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#080B14]/85 border border-white/10"
                  >
                    <span className="font-mono text-slate-300">{rec.periodKey}</span>
                    <span className="text-slate-400 tabular-nums">
                      {rec.aiTokens.toLocaleString()} tokens · {rec.cloudExecutionMinutes}m cloud ·{' '}
                      {rec.deploymentsCount} deploys
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Payments */}
      {activeTab === 'payments' && (
        <div className="rounded-2xl card-glass-purple overflow-hidden">
          {overview.payments.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 space-y-2">
              <CreditCard className="w-6 h-6 text-slate-600 mx-auto" />
              <p>No payments recorded yet. Real transactions appear here after verified checkout.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-white/10 bg-[#080B14]/70 text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reference / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {overview.payments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono">
                        {new Date(pay.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 capitalize">
                        {pay.planId} ({pay.billingCycle})
                      </td>
                      <td className="py-3 px-4 capitalize">{pay.provider}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {formatCurrencyCents(pay.amountCents, pay.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium ${
                            pay.status === 'succeeded'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : pay.status === 'failed'
                                ? 'bg-rose-500/15 text-rose-300'
                                : pay.status === 'refunded'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {pay.status === 'failed' && <XCircle className="w-3 h-3" />}
                          {pay.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                        {pay.failureReason || pay.providerPaymentId || pay.providerOrderOrSessionId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Invoices */}
      {activeTab === 'invoices' && (
        <div className="rounded-2xl card-glass-purple overflow-hidden">
          {overview.invoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 space-y-2">
              <FileText className="w-6 h-6 text-slate-600 mx-auto" />
              <p>No invoices generated yet. Invoices are automatically issued for verified payments.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-white/10 bg-[#080B14]/70 text-slate-400">
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Issued</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {overview.invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono text-white">{inv.invoiceNumber}</td>
                      <td className="py-3 px-4 font-mono">
                        {new Date(inv.issuedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4">
                        {inv.planName} ({inv.billingCycle})
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {formatCurrencyCents(inv.amountCents, inv.currency)}
                      </td>
                      <td className="py-3 px-4 uppercase text-[11px]">{inv.status}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="px-2.5 py-1 rounded-lg border border-white/15 hover:bg-white/5 text-[11px] text-slate-200 transition-colors"
                        >
                          View Invoice
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Credit Ledger */}
      {activeTab === 'credits' && (
        <div className="rounded-2xl card-glass-purple overflow-hidden">
          {overview.creditHistory.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No credit deductions or adjustments recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-white/10 bg-[#080B14]/70 text-slate-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Delta</th>
                    <th className="py-3 px-4 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {overview.creditHistory.map((tx) => (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                        {new Date(tx.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">{tx.kind}</td>
                      <td className="py-3 px-4">{tx.description}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums ${
                          tx.delta >= 0 ? 'text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                        {tx.balanceAfter.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Subscription History */}
      {activeTab === 'subscriptions' && (
        <div className="rounded-2xl card-glass-purple overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-white/10 bg-[#080B14]/70 text-slate-400">
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Cycle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Period Start</th>
                  <th className="py-3 px-4">Period End</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-slate-300">
                {overview.subscriptionHistory.map((sub) => (
                  <tr key={sub.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-medium uppercase">{sub.planId}</td>
                    <td className="py-3 px-4 capitalize">{sub.billingCycle}</td>
                    <td className="py-3 px-4">{sub.status}</td>
                    <td className="py-3 px-4 capitalize">{sub.provider}</td>
                    <td className="py-3 px-4 font-mono">
                      {new Date(sub.currentPeriodStart).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Invoice Receipt Modal */}
      <Modal
        open={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={selectedInvoice ? `Invoice ${selectedInvoice.invoiceNumber}` : 'Invoice'}
        subtitle="Verified ProjectForge AI billing receipt"
      >
        {selectedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-[#080B14] border border-white/10 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Billed To</span>
                <span className="font-mono text-slate-200">{selectedInvoice.userEmail}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Plan</span>
                <span className="text-white font-medium">
                  {selectedInvoice.planName} ({selectedInvoice.billingCycle})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Service Period</span>
                <span className="font-mono text-slate-300">
                  {new Date(selectedInvoice.periodStart).toLocaleDateString()} –{' '}
                  {new Date(selectedInvoice.periodEnd).toLocaleDateString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Issued At</span>
                <span className="font-mono text-slate-300">
                  {new Date(selectedInvoice.issuedAt).toLocaleString()}
                </span>
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between items-center">
                <span className="text-slate-300 font-medium">Total Paid</span>
                <span className="font-display text-lg font-bold text-white tabular-nums">
                  {formatCurrencyCents(selectedInvoice.amountCents, selectedInvoice.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 text-slate-200 hover:bg-white/5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="btn-purple-gradient px-4 py-2 rounded-xl text-white font-medium"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </motion.div>
  );
}
