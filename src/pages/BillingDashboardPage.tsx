import { useCallback, useEffect, useState } from 'react';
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
        : 'bg-gradient-to-r from-violet-500 to-blue-500';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-300 font-medium">{label}</span>
        <span className="font-mono text-zinc-400 tabular-nums">{valueLabel}</span>
      </div>
      <div className="h-2 rounded-full bg-[#09090B] border border-zinc-800/80 overflow-hidden">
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
      <div className="max-w-6xl mx-auto py-16 flex items-center justify-center gap-2 text-sm text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading subscription, credit balance, and usage telemetry...</span>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="max-w-6xl mx-auto p-6 rounded-xl bg-[#111114] border border-rose-500/30 text-sm text-rose-200">
        {notice?.text || 'Billing overview unavailable.'}
      </div>
    );
  }

  const { subscription, plan, credits, usage, percentages, warnings } = overview;
  const isPaidActive = plan.id !== 'free' && subscription.status === 'active';
  const providerEntries = Object.entries(usage.aiProviderUsage || {});

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
            Billing &amp; Usage Metering
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Manage your subscription for <span className="text-zinc-200">{overview.user.email}</span>,
            monitor AI credit consumption, and download verified invoices.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 rounded-lg bg-[#111114] border border-zinc-800 hover:border-zinc-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'pricing' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Compare Plans &amp; Upgrade</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {notice && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center gap-2 ${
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
              className={`p-3.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-3 ${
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
                className="px-2.5 py-1 rounded bg-[#09090B] border border-current text-[11px] font-medium hover:opacity-90"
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
        <section className="lg:col-span-2 p-6 rounded-xl bg-[#111114] border border-zinc-800/80 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-500">
                  Current Plan
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                    subscription.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {subscription.status}
                </span>
                {subscription.cancelAtPeriodEnd && (
                  <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                    Cancels at Period End
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl font-semibold text-zinc-50 mt-1">
                {plan.name}{' '}
                <span className="text-sm font-normal text-zinc-400">
                  ({subscription.billingCycle})
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-1">{plan.tagline}</p>
            </div>

            <div className="text-right">
              <div className="font-display text-2xl font-bold text-zinc-50 tabular-nums">
                {plan.id === 'free'
                  ? '$0'
                  : formatCurrencyCents(
                      subscription.billingCycle === 'yearly'
                        ? plan.yearlyPriceCents
                        : plan.monthlyPriceCents,
                      plan.currency
                    )}
              </div>
              <div className="text-[11px] text-zinc-500">
                per {subscription.billingCycle === 'yearly' ? 'year' : 'month'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 text-xs">
            <div>
              <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                <span>Billing Period</span>
              </div>
              <div className="font-mono text-zinc-200 mt-0.5">{usage.periodKey}</div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Next Renewal / End</div>
              <div className="font-mono text-zinc-200 mt-0.5">
                {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Payment Source</div>
              <div className="font-mono text-zinc-200 mt-0.5 capitalize">
                {subscription.provider === 'internal' ? 'Free Tier (No Card)' : subscription.provider}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate({ name: 'pricing' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500"
            >
              <span>{plan.id === 'free' ? 'Upgrade Plan' : 'Change Plan'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

            {isPaidActive && !subscription.cancelAtPeriodEnd && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleCancel(false)}
                className="px-3.5 py-2 text-xs font-medium text-zinc-300 rounded-lg border border-zinc-800 hover:bg-zinc-900 disabled:opacity-50"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-300 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50"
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
                className="px-3.5 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 rounded-lg border border-zinc-800/80 hover:bg-zinc-900 disabled:opacity-50"
              >
                Downgrade to Free
              </button>
            )}
          </div>
        </section>

        {/* Credits Card */}
        <section className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">AI Credits Remaining</span>
              <Coins className="w-4 h-4 text-violet-400" aria-hidden="true" />
            </div>
            <div className="font-display text-3xl font-bold text-zinc-50 tabular-nums">
              {credits.balance.toLocaleString()}
            </div>
            <div className="text-xs text-zinc-400">
              of {credits.monthlyAllowance.toLocaleString()} monthly allowance ({credits.periodKey})
            </div>
          </div>

          <MeterBar
            label="Credit Utilization"
            valueLabel={`${percentages.credits}% used`}
            percent={percentages.credits}
          />

          <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80 text-[11px] text-zinc-400 space-y-1">
            <div className="flex justify-between">
              <span>AI Generations ({usage.periodKey})</span>
              <span className="font-mono text-zinc-200 tabular-nums">
                {usage.aiGenerations.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span>AI Tokens Processed</span>
              <span className="font-mono text-zinc-200 tabular-nums">
                {usage.aiTokens.toLocaleString()}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 pb-3">
        {(
          [
            { id: 'usage', label: 'Usage Metering' },
            { id: 'payments', label: `Payments (${overview.payments.length})` },
            { id: 'invoices', label: `Invoices (${overview.invoices.length})` },
            { id: 'credits', label: `Credit Ledger (${overview.creditHistory.length})` },
            { id: 'subscriptions', label: `Subscription History (${overview.subscriptionHistory.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors ${
              activeTab === tab.id
                ? 'bg-zinc-800 text-zinc-50'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Usage Metering */}
      {activeTab === 'usage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-5">
            <h2 className="font-display text-base font-semibold text-zinc-100">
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

          <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-5">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              AI Provider Consumption Breakdown
            </h2>
            {providerEntries.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6">
                No AI generation runs metered yet for {usage.periodKey}. Prompts run in the AI Builder
                automatically record real token &amp; provider metrics here.
              </p>
            ) : (
              <div className="space-y-3">
                {providerEntries.map(([provider, stats]) => (
                  <div
                    key={provider}
                    className="p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium text-zinc-100 uppercase">{provider}</div>
                      <div className="text-[11px] text-zinc-500">
                        {stats.generations} generation{stats.generations === 1 ? '' : 's'}
                      </div>
                    </div>
                    <div className="font-mono text-zinc-200 tabular-nums">
                      {stats.tokens.toLocaleString()} tokens
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-zinc-800/80">
              <h3 className="text-xs font-medium text-zinc-300 mb-2">Monthly Usage History</h3>
              <div className="space-y-1.5">
                {overview.usageHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded bg-[#09090B] border border-zinc-800/70"
                  >
                    <span className="font-mono text-zinc-300">{rec.periodKey}</span>
                    <span className="text-zinc-400 tabular-nums">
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
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          {overview.payments.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 space-y-2">
              <CreditCard className="w-6 h-6 text-zinc-600 mx-auto" />
              <p>No payments recorded yet. Real transactions appear here after verified checkout.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reference / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {overview.payments.map((pay) => (
                    <tr key={pay.id}>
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
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                            pay.status === 'succeeded'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : pay.status === 'failed'
                                ? 'bg-rose-500/15 text-rose-300'
                                : pay.status === 'refunded'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {pay.status === 'failed' && <XCircle className="w-3 h-3" />}
                          {pay.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-400">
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
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          {overview.invoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 space-y-2">
              <FileText className="w-6 h-6 text-zinc-600 mx-auto" />
              <p>No invoices generated yet. Invoices are automatically issued for verified payments.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Issued</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {overview.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-3 px-4 font-mono text-zinc-100">{inv.invoiceNumber}</td>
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
                          className="px-2.5 py-1 rounded border border-zinc-700 hover:bg-zinc-800 text-[11px] text-zinc-200"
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
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          {overview.creditHistory.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No credit deductions or adjustments recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Delta</th>
                    <th className="py-3 px-4 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {overview.creditHistory.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-400">
                        {new Date(tx.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">{tx.kind}</td>
                      <td className="py-3 px-4">{tx.description}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums ${
                          tx.delta >= 0 ? 'text-emerald-400' : 'text-zinc-300'
                        }`}
                      >
                        {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-100">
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
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Cycle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Period Start</th>
                  <th className="py-3 px-4">Period End</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                {overview.subscriptionHistory.map((sub) => (
                  <tr key={sub.id}>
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
            <div className="p-4 rounded-lg bg-[#09090B] border border-zinc-800 space-y-2">
              <div className="flex justify-between">
                <span className="text-zinc-500">Billed To</span>
                <span className="font-mono text-zinc-200">{selectedInvoice.userEmail}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Plan</span>
                <span className="text-zinc-100 font-medium">
                  {selectedInvoice.planName} ({selectedInvoice.billingCycle})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Service Period</span>
                <span className="font-mono text-zinc-300">
                  {new Date(selectedInvoice.periodStart).toLocaleDateString()} –{' '}
                  {new Date(selectedInvoice.periodEnd).toLocaleDateString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Issued At</span>
                <span className="font-mono text-zinc-300">
                  {new Date(selectedInvoice.issuedAt).toLocaleString()}
                </span>
              </div>
              <div className="pt-2 border-t border-zinc-800 flex justify-between items-center">
                <span className="text-zinc-300 font-medium">Total Paid</span>
                <span className="font-display text-lg font-bold text-zinc-50 tabular-nums">
                  {formatCurrencyCents(selectedInvoice.amountCents, selectedInvoice.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-900"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-white font-medium"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
