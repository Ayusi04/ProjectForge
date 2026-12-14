import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Users,
} from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import {
  adjustAdminUserCredits,
  fetchAdminOverview,
  fetchAdminUsers,
  formatCurrencyCents,
  refundAdminPayment,
  updateAdminPlanLimits,
  updateAdminUserRole,
} from '../services/billingService';
import type {
  AdminOverviewResponse,
  AdminRoleType,
  AdminUserSummary,
  AppRoute,
  PlanId,
  SubscriptionPlan,
} from '../types';

interface AdminDashboardPageProps {
  currentUserEmail: string;
  onNavigate: (route: AppRoute) => void;
}

export function AdminDashboardPage({
  currentUserEmail,
  onNavigate,
}: AdminDashboardPageProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'plans' | 'users' | 'payments' | 'securityEvents'
  >('overview');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');

  // Plan editor drafts keyed by PlanId
  const [planDrafts, setPlanDrafts] = useState<Record<string, SubscriptionPlan>>({});
  const [savingPlanId, setSavingPlanId] = useState<PlanId | null>(null);

  // Credit adjustment modal state
  const [creditTarget, setCreditTarget] = useState<AdminUserSummary | null>(null);
  const [creditDelta, setCreditDelta] = useState('500');
  const [creditReason, setCreditReason] = useState('Support credit grant');
  const [creditBusy, setCreditBusy] = useState(false);

  // Refund busy
  const [refundBusyId, setRefundBusyId] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setAccessDenied(null);
    const [ovRes, usrRes] = await Promise.all([fetchAdminOverview(), fetchAdminUsers()]);
    setLoading(false);

    if (ovRes.status === 401 || ovRes.status === 403 || usrRes.status === 401 || usrRes.status === 403) {
      setAccessDenied(
        ovRes.error ||
          usrRes.error ||
          '403 Forbidden: Administrator privileges are required to view this console.'
      );
      return;
    }

    if (!ovRes.ok || !ovRes.data) {
      setNotice({ type: 'error', text: ovRes.error || 'Failed to load admin analytics.' });
      return;
    }

    setOverview(ovRes.data);
    const drafts: Record<string, SubscriptionPlan> = {};
    for (const p of ovRes.data.plans) {
      drafts[p.id] = { ...p };
    }
    setPlanDrafts(drafts);

    if (usrRes.ok && usrRes.data) {
      setUsers(usrRes.data.users);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleSavePlan = async (planId: PlanId) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    setSavingPlanId(planId);
    setNotice(null);

    const res = await updateAdminPlanLimits(planId, {
      monthlyPriceCents: draft.monthlyPriceCents,
      yearlyPriceCents: draft.yearlyPriceCents,
      monthlyAiCredits: draft.monthlyAiCredits,
      maxProjects: draft.maxProjects,
      cloudExecutionMinutes: draft.cloudExecutionMinutes,
      storageLimitMb: draft.storageLimitMb,
      maxDeploymentsPerMonth: draft.maxDeploymentsPerMonth,
      allowedAiProviders: draft.allowedAiProviders,
      githubIntegration: draft.githubIntegration,
      customDomains: draft.customDomains,
      priorityProcessing: draft.priorityProcessing,
      teamCollaboration: draft.teamCollaboration,
      advancedPermissions: draft.advancedPermissions,
      customInfrastructure: draft.customInfrastructure,
      prioritySupport: draft.prioritySupport,
    });

    setSavingPlanId(null);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Failed to update plan limits.' });
      return;
    }

    setNotice({ type: 'success', text: `Updated "${draft.name}" plan quotas and limits.` });
    await loadAdminData();
  };

  const handleRoleChange = async (userId: string, nextRole: AdminRoleType) => {
    setNotice(null);
    const res = await updateAdminUserRole(userId, nextRole);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Unable to update user role.' });
      return;
    }
    setNotice({ type: 'success', text: `Updated RBAC role to "${nextRole}".` });
    await loadAdminData();
  };

  const handleAdjustCreditsSubmit = async () => {
    if (!creditTarget) return;
    const delta = Number(creditDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      setNotice({ type: 'error', text: 'Enter a non-zero integer credit adjustment.' });
      return;
    }
    setCreditBusy(true);
    const res = await adjustAdminUserCredits(creditTarget.userId, delta, creditReason);
    setCreditBusy(false);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Failed to adjust credits.' });
      return;
    }
    setCreditTarget(null);
    setNotice({
      type: 'success',
      text: `Adjusted ${creditTarget.email} credits by ${delta > 0 ? `+${delta}` : delta}.`,
    });
    await loadAdminData();
  };

  const handleRefund = async (paymentId: string) => {
    setRefundBusyId(paymentId);
    setNotice(null);
    const res = await refundAdminPayment(paymentId, 'Admin dashboard refund');
    setRefundBusyId(null);
    if (!res.ok) {
      setNotice({ type: 'error', text: res.error || 'Refund failed.' });
      return;
    }
    setNotice({ type: 'success', text: `Payment ${paymentId} refunded via payment provider.` });
    await loadAdminData();
  };

  if (loading && !overview && !accessDenied) {
    return (
      <div className="max-w-7xl mx-auto py-16 flex items-center justify-center gap-2 text-sm text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Verifying administrator privileges...</span>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="max-w-xl mx-auto mt-10 p-8 rounded-xl bg-[#111114] border border-rose-500/30 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6 text-rose-400" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-xl font-semibold text-zinc-50">
            403 · Administrator Access Required
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">{accessDenied}</p>
          <p className="text-[11px] font-mono text-zinc-500 pt-1">
            Signed in as: {currentUserEmail}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ name: 'dashboard' })}
          className="px-4 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500"
        >
          Return to Workspace Overview
        </button>
      </div>
    );
  }

  if (!overview) return null;

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const distributionEntries = Object.entries(overview.subscriptionDistribution);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/30 text-[11px] font-medium text-violet-300 mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Platform Admin RBAC Console</span>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
            SaaS Revenue, Quotas &amp; User Governance
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Inspect verified revenue metrics, adjust subscription tier quotas, manage RBAC roles,
            and process refunds.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAdminData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 rounded-lg bg-[#111114] border border-zinc-800 hover:border-zinc-700 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Analytics</span>
        </button>
      </div>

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

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 pb-3">
        {(
          [
            { id: 'overview', label: 'Analytics & Consumption', icon: ShieldCheck },
            { id: 'plans', label: 'Plan Limits Editor', icon: Sliders },
            { id: 'users', label: `Users & RBAC (${users.length})`, icon: Users },
            { id: 'payments', label: `Payments & Refunds (${overview.payments.length})`, icon: CreditCard },
            {
              id: 'securityEvents',
              label: `Security & Monitoring (${overview.securityEvents?.length ?? 0})`,
              icon: ShieldAlert,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'overview' | 'plans' | 'users' | 'payments' | 'securityEvents')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                activeTab === tab.id
                  ? 'bg-zinc-800 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80">
              <div className="text-xs text-zinc-400">Monthly Recurring Revenue (MRR)</div>
              <div className="font-display text-2xl font-bold text-zinc-50 mt-2 tabular-nums">
                {formatCurrencyCents(overview.monthlyRecurringRevenueCents)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Computed strictly from verified paid subscriptions
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80">
              <div className="text-xs text-zinc-400">Total Collected Payments</div>
              <div className="font-display text-2xl font-bold text-zinc-50 mt-2 tabular-nums">
                {formatCurrencyCents(overview.totalCollectedCents)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {overview.payments.filter((p) => p.status === 'succeeded').length} verified payments
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80">
              <div className="text-xs text-zinc-400">Registered Users</div>
              <div className="font-display text-2xl font-bold text-zinc-50 mt-2 tabular-nums">
                {overview.totalUsers}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {overview.activeSubscriptions} active subscriptions ({overview.activePaidSubscriptions}{' '}
                paid)
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80">
              <div className="text-xs text-zinc-400">AI Consumption ({overview.periodKey})</div>
              <div className="font-display text-2xl font-bold text-zinc-50 mt-2 tabular-nums">
                {overview.consumption.totalAiTokens.toLocaleString()}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {overview.consumption.totalAiGenerations} generations ·{' '}
                {overview.consumption.totalCloudMinutes}m cloud ·{' '}
                {overview.consumption.totalStorageMb} MB storage
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4">
              <h2 className="font-display text-sm font-semibold text-zinc-100">
                Subscription Tier Distribution
              </h2>
              <div className="space-y-3">
                {distributionEntries.map(([tier, count]) => {
                  const pct =
                    overview.activeSubscriptions > 0
                      ? Math.round((count / overview.activeSubscriptions) * 100)
                      : 0;
                  return (
                    <div key={tier} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-mono text-zinc-300">{tier}</span>
                        <span className="text-zinc-400 tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#09090B] border border-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-violet-500 to-blue-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4">
              <h2 className="font-display text-sm font-semibold text-zinc-100">
                Payment Gateway Readiness
              </h2>
              <div className="space-y-3">
                {overview.paymentProviders.map((prov) => (
                  <div
                    key={prov.id}
                    className="p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-100">{prov.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] ${
                          prov.configured
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {prov.configured ? 'Configured' : 'Not Configured'}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Webhook secret: {prov.webhookConfigured ? 'Set' : 'Missing'}
                      {prov.missingEnvVars.length > 0
                        ? ` · Missing: ${prov.missingEnvVars.join(', ')}`
                        : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Plan Limits Editor */}
      {activeTab === 'plans' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {overview.plans.map((p) => {
            const draft = planDrafts[p.id] ?? p;
            const updateDraft = (patch: Partial<SubscriptionPlan>) =>
              setPlanDrafts((prev) => ({
                ...prev,
                [p.id]: { ...draft, ...patch },
              }));

            return (
              <section
                key={p.id}
                className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                  <div>
                    <span className="font-mono text-[11px] text-zinc-500">{draft.tier}</span>
                    <h2 className="font-display text-base font-semibold text-zinc-100">
                      {draft.name} Plan Limits
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={savingPlanId === p.id}
                    onClick={() => void handleSavePlan(p.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white font-medium disabled:opacity-50"
                  >
                    {savingPlanId === p.id ? 'Saving...' : 'Save Plan Limits'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-zinc-400">Monthly Price (USD cents)</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.monthlyPriceCents}
                      onChange={(e) =>
                        updateDraft({ monthlyPriceCents: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400">Yearly Price (USD cents)</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.yearlyPriceCents}
                      onChange={(e) =>
                        updateDraft({ yearlyPriceCents: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400">Monthly AI Credits</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.monthlyAiCredits}
                      onChange={(e) =>
                        updateDraft({ monthlyAiCredits: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400">Max Projects</span>
                    <input
                      type="number"
                      min={1}
                      value={draft.maxProjects}
                      onChange={(e) =>
                        updateDraft({ maxProjects: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400">Cloud Execution Min / Mo</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.cloudExecutionMinutes}
                      onChange={(e) =>
                        updateDraft({ cloudExecutionMinutes: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400">Storage Limit (MB)</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.storageLimitMb}
                      onChange={(e) =>
                        updateDraft({ storageLimitMb: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1 col-span-2">
                    <span className="text-zinc-400">Max Deployments / Month</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.maxDeploymentsPerMonth}
                      onChange={(e) =>
                        updateDraft({ maxDeploymentsPerMonth: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/80">
                  {(
                    [
                      ['githubIntegration', 'GitHub Integration'],
                      ['customDomains', 'Custom Domains'],
                      ['priorityProcessing', 'Priority Processing'],
                      ['teamCollaboration', 'Team Collaboration'],
                      ['advancedPermissions', 'Advanced RBAC'],
                      ['customInfrastructure', 'Custom Infra'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-2 text-zinc-300">
                      <input
                        type="checkbox"
                        checked={draft[key]}
                        onChange={(e) => updateDraft({ [key]: e.target.checked })}
                        className="rounded border-zinc-700 bg-[#09090B] accent-violet-500"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 3: Users & RBAC */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Filter users by email, name, or role..."
              className="w-full max-w-sm px-3.5 py-2 text-xs rounded-lg bg-[#111114] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Credits</th>
                    <th className="py-3 px-4">AI Tokens</th>
                    <th className="py-3 px-4">Cloud Min</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {filteredUsers.map((u) => (
                    <tr key={u.userId}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-zinc-100">{u.displayName}</div>
                        <div className="font-mono text-[11px] text-zinc-500">{u.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={u.role}
                          onChange={(e) =>
                            void handleRoleChange(u.userId, e.target.value as AdminRoleType)
                          }
                          className="px-2 py-1 rounded bg-[#09090B] border border-zinc-800 text-zinc-200 text-xs"
                        >
                          <option value="user">user</option>
                          <option value="admin">admin</option>
                          <option value="super_admin">super_admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 font-mono">{u.planTier}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {u.creditBalance.toLocaleString()} / {u.monthlyAllowance.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {u.aiTokens.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">{u.cloudMinutes}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setCreditTarget(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-700 hover:bg-zinc-800 text-[11px] text-zinc-200"
                        >
                          <Coins className="w-3 h-3 text-violet-400" />
                          <span>Adjust Credits</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Payments & Refunds */}
      {activeTab === 'payments' && (
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          {overview.payments.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No payment transactions recorded yet. Real Stripe and Razorpay payments will appear
              here once processed and verified.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">User Email</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {overview.payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="py-3 px-4 font-mono">
                        {new Date(pay.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 font-mono">{pay.userEmail}</td>
                      <td className="py-3 px-4 uppercase">
                        {pay.planId} ({pay.billingCycle})
                      </td>
                      <td className="py-3 px-4 capitalize">{pay.provider}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {formatCurrencyCents(pay.amountCents, pay.currency)}
                      </td>
                      <td className="py-3 px-4">{pay.status}</td>
                      <td className="py-3 px-4 text-right">
                        {pay.status === 'succeeded' ? (
                          <button
                            type="button"
                            disabled={refundBusyId === pay.id}
                            onClick={() => void handleRefund(pay.id)}
                            className="px-2.5 py-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 text-[11px]"
                          >
                            {refundBusyId === pay.id ? 'Refunding...' : 'Issue Refund'}
                          </button>
                        ) : (
                          <span className="text-zinc-500 text-[11px]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Security & Monitoring Events */}
      {activeTab === 'securityEvents' && (
        <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
          {!overview.securityEvents || overview.securityEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No security audit events or rate limit warnings logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-zinc-800/80 bg-[#0C0C0F] text-zinc-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Event Type</th>
                    <th className="py-3 px-4">Severity</th>
                    <th className="py-3 px-4">IP / User</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {overview.securityEvents.map((evt) => (
                    <tr key={evt.id}>
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-400">
                        {new Date(evt.timestamp).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-200">{evt.eventType}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase ${
                            evt.severity === 'critical' || evt.severity === 'high'
                              ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              : evt.severity === 'medium'
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {evt.severity}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div>{evt.ip}</div>
                        <div className="text-zinc-500">{evt.userEmail || 'Unauthenticated'}</div>
                      </td>
                      <td className="py-3 px-4 text-zinc-300">{evt.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Adjust Credits Modal */}
      <Modal
        open={Boolean(creditTarget)}
        onClose={() => setCreditTarget(null)}
        title="Adjust User AI Credits"
        subtitle={creditTarget ? `Account: ${creditTarget.email}` : undefined}
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-zinc-300 mb-1.5">
              Credit Delta (positive to grant, negative to deduct)
            </label>
            <input
              type="number"
              value={creditDelta}
              onChange={(e) => setCreditDelta(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1.5">Audit Reason</label>
            <input
              type="text"
              value={creditReason}
              onChange={(e) => setCreditReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreditTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={creditBusy}
              onClick={() => void handleAdjustCreditsSubmit()}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 text-white font-medium disabled:opacity-50"
            >
              {creditBusy ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
