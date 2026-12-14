import { getCreditHistory } from './creditService.ts';
import { getUserInvoices } from './invoiceService.ts';
import { getPaymentProvidersStatus, getUserPayments } from './paymentService.ts';
import {
  getActiveSubscription,
  getAllPlans,
  getSubscriptionHistory,
} from './subscriptionService.ts';
import { getUsageHistory, getUsageSummaryWithWarnings } from './usageService.ts';

export function getUserBillingOverview(userId: string, userEmail: string) {
  const subscription = getActiveSubscription(userId, userEmail);
  const plans = getAllPlans();
  const usageSummary = getUsageSummaryWithWarnings(userId, userEmail);
  const subscriptionHistory = getSubscriptionHistory(userId);
  const payments = getUserPayments(userId);
  const invoices = getUserInvoices(userId);
  const creditHistory = getCreditHistory(userId);
  const usageHistory = getUsageHistory(userId);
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
