import crypto from 'node:crypto';
import {
  commitBillingState,
  getBillingState,
  getCurrentPeriodKey,
  type InvoiceRecord,
  type PaymentRecord,
  type SubscriptionPlanRecord,
  type UserSubscriptionRecord,
} from './billingStore.ts';

export function issueInvoiceForPayment(params: {
  payment: PaymentRecord;
  subscription: UserSubscriptionRecord;
  plan: SubscriptionPlanRecord;
}): InvoiceRecord {
  const state = getBillingState();
  const existing = state.invoices.find((inv) => inv.paymentId === params.payment.id);
  if (existing) return existing;

  const periodKey = getCurrentPeriodKey().replace('-', '');
  const seq = String(state.invoices.length + 1).padStart(4, '0');
  const invoiceNumber = `INV-${periodKey}-${seq}`;

  const invoice: InvoiceRecord = {
    id: `inv_${crypto.randomUUID()}`,
    invoiceNumber,
    userId: params.payment.userId,
    userEmail: params.payment.userEmail,
    paymentId: params.payment.id,
    planId: params.plan.id,
    planName: params.plan.name,
    billingCycle: params.payment.billingCycle,
    amountCents: params.payment.amountCents,
    currency: params.payment.currency,
    status: 'paid',
    periodStart: params.subscription.currentPeriodStart,
    periodEnd: params.subscription.currentPeriodEnd,
    issuedAt: new Date().toISOString(),
  };

  state.invoices.unshift(invoice);
  commitBillingState();
  return invoice;
}

export function getUserInvoices(userId: string): InvoiceRecord[] {
  const state = getBillingState();
  return state.invoices.filter((inv) => inv.userId === userId);
}

export function getInvoiceByIdForUser(
  invoiceId: string,
  userId: string,
  isAdmin: boolean
): InvoiceRecord | null {
  const state = getBillingState();
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;
  if (!isAdmin && inv.userId !== userId) return null;
  return inv;
}

export function getInvoiceWithAccessCheck(
  invoiceId: string,
  userId: string,
  isAdmin: boolean
): { status: 'ok'; invoice: InvoiceRecord } | { status: 'not_found' } | { status: 'forbidden' } {
  const state = getBillingState();
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return { status: 'not_found' };
  if (!isAdmin && inv.userId !== userId) return { status: 'forbidden' };
  return { status: 'ok', invoice: inv };
}

export function markInvoiceRefunded(paymentId: string): void {
  const state = getBillingState();
  for (const inv of state.invoices) {
    if (inv.paymentId === paymentId) {
      inv.status = 'refunded';
    }
  }
  commitBillingState();
}
