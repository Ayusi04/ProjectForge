import { getCreditHistory } from './creditService.ts';
import { getUserInvoices } from './invoiceService.ts';
import { getPaymentProvidersStatus, getUserPayments } from './paymentService.ts';
import {
  getActiveSubscription,
  getAllPlans,
  getSubscriptionHistory,
} from './subscriptionService.ts';
import { getUsageHistory, getUsageSummaryWithWarnings } from './usageService.ts';

export async function getUserBillingOverview(userId: string, userEmail: string) {
  const subscription = await getActiveSubscription(userId, userEmail);
  const [
    plans,
    usageSummary,
    subscriptionHistory,
    payments,
    invoices,
    creditHistory,
    usageHistory,
  ] = await Promise.all([
    getAllPlans(),
    getUsageSummaryWithWarnings(userId, userEmail),
    getSubscriptionHistory(userId),
    getUserPayments(userId),
    getUserInvoices(userId),
    getCreditHistory(userId),
    getUsageHistory(userId),
  ]);
  const paymentProviders = getPaymentProvidersStatus();

  return {
    subscription,
    plan: usageSummary.plan,
    plans,
    credits: usageSummary.credits,
    usage: usageSummary.usage,
    percentages: usageSummary.percentages,
    warnings: usageSummary.warnings,
    subscriptionHistory,
    usageHistory,
    payments,
    invoices,
    creditHistory,
    paymentProviders,
  };
}
