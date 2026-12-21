import crypto from 'node:crypto';
import {
  assertBillingWritesAllowed,
  trackBillingOperation,
} from '../middleware/billingWriteQuiesce.ts';
import {
  getBillingRepository,
  getCurrentPeriodKey,
  type InvoiceRecord,
  type PaymentRecord,
  type SubscriptionPlanRecord,
  type UserSubscriptionRecord,
} from './billingStore.ts';

export async function issueInvoiceForPayment(params: {
  payment: PaymentRecord;
  subscription: UserSubscriptionRecord;
  plan: SubscriptionPlanRecord;
}): Promise<InvoiceRecord> {
  assertBillingWritesAllowed('issueInvoiceForPayment');
  return trackBillingOperation('issue_invoice', async () => {
    const repo = getBillingRepository();
    const existing = await repo.getInvoiceByPaymentId(params.payment.id);
    if (existing) return existing;

    const periodKey = getCurrentPeriodKey().replace('-', '');
    const count = await repo.countInvoices();
    const seq = String(count + 1).padStart(4, '0');
    const invoiceNumber = `INV-${periodKey}-${seq}`;
    const nowIso = new Date().toISOString();

    const buildInvoice = (num: string): InvoiceRecord => ({
      id: crypto.randomUUID(),
      invoiceNumber: num,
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
      issuedAt: nowIso,
    });

    try {
      return await repo.insertInvoice(buildInvoice(invoiceNumber));
    } catch (err) {
      const existingAfterRace = await repo.getInvoiceByPaymentId(params.payment.id);
      if (existingAfterRace) return existingAfterRace;
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
        return repo.insertInvoice(buildInvoice(`${invoiceNumber}-${suffix}`));
      }
      throw err;
    }
  });
}

export async function getUserInvoices(userId: string): Promise<InvoiceRecord[]> {
  return getBillingRepository().listInvoices(userId, 100);
}

export async function getInvoiceByIdForUser(
  invoiceId: string,
  userId: string,
  isAdmin: boolean
): Promise<InvoiceRecord | null> {
  const inv = await getBillingRepository().getInvoiceById(invoiceId);
  if (!inv) return null;
  if (!isAdmin && inv.userId !== userId) return null;
  return inv;
}

export async function getInvoiceWithAccessCheck(
  invoiceId: string,
  userId: string,
  isAdmin: boolean
): Promise<
  { status: 'ok'; invoice: InvoiceRecord } | { status: 'not_found' } | { status: 'forbidden' }
> {
  const inv = await getBillingRepository().getInvoiceById(invoiceId);
  if (!inv) return { status: 'not_found' };
  if (!isAdmin && inv.userId !== userId) return { status: 'forbidden' };
  return { status: 'ok', invoice: inv };
}

export async function markInvoiceRefunded(paymentId: string): Promise<void> {
  assertBillingWritesAllowed('markInvoiceRefunded');
  return trackBillingOperation('mark_invoice_refunded', async () => {
    await getBillingRepository().markInvoicesRefundedByPaymentId(paymentId);
  });
}
