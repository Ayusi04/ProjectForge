import crypto from 'node:crypto';
import {
  withBillingWriteAdmission,
} from '../middleware/billingWriteQuiesce.ts';
import {
  getBillingRepository,
  type BillingCycle,
  type InvoiceRecord,
  type PaymentProviderId,
  type PaymentRecord,
  type PlanId,
  type UserSubscriptionRecord,
} from './billingStore.ts';
import { getAppUrl } from '../oauthHelpers.ts';
import { issueInvoiceForPayment, markInvoiceRefunded } from './invoiceService.ts';
import {
  activatePaidOrVerifiedSubscription,
  downgradeToFreePlan,
  getPlanById,
} from './subscriptionService.ts';

export interface PaymentProviderReadiness {
  id: PaymentProviderId;
  name: string;
  configured: boolean;
  webhookConfigured: boolean;
  publicKey: string | null; // Publishable/Key ID only — NEVER secrets
  missingEnvVars: string[];
  setupInstructions: string[];
}

export function getPaymentProvidersStatus(): PaymentProviderReadiness[] {
  const stripeSecret = process.env['STRIPE_SECRET_KEY']?.trim() || '';
  const stripePub = process.env['STRIPE_PUBLISHABLE_KEY']?.trim() || '';
  const stripeWebhook = process.env['STRIPE_WEBHOOK_SECRET']?.trim() || '';

  const razorKeyId = process.env['RAZORPAY_KEY_ID']?.trim() || '';
  const razorSecret = process.env['RAZORPAY_KEY_SECRET']?.trim() || '';
  const razorWebhook = process.env['RAZORPAY_WEBHOOK_SECRET']?.trim() || '';

  const stripeMissing = [
    ...(!stripeSecret ? ['STRIPE_SECRET_KEY'] : []),
    ...(!stripePub ? ['STRIPE_PUBLISHABLE_KEY'] : []),
  ];
  const razorMissing = [
    ...(!razorKeyId ? ['RAZORPAY_KEY_ID'] : []),
    ...(!razorSecret ? ['RAZORPAY_KEY_SECRET'] : []),
  ];

  return [
    {
      id: 'stripe',
      name: 'Stripe',
      configured: Boolean(stripeSecret && stripePub),
      webhookConfigured: Boolean(stripeWebhook),
      publicKey: stripePub || null,
      missingEnvVars: stripeMissing,
      setupInstructions: [
        'Copy your Secret key and Publishable key from the Stripe Dashboard (Developers > API keys).',
        'Add STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, and STRIPE_WEBHOOK_SECRET in Settings > Secrets.',
        `Configure your Stripe webhook endpoint URL to ${getAppUrl()}/api/billing/webhooks/stripe.`,
      ],
    },
    {
      id: 'razorpay',
      name: 'Razorpay',
      configured: Boolean(razorKeyId && razorSecret),
      webhookConfigured: Boolean(razorWebhook),
      publicKey: razorKeyId || null,
      missingEnvVars: razorMissing,
      setupInstructions: [
        'Generate Key ID and Key Secret in the Razorpay Dashboard (Account & Settings > API Keys).',
        'Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in Settings > Secrets.',
        `Configure your Razorpay webhook URL to ${getAppUrl()}/api/billing/webhooks/razorpay.`,
      ],
    },
  ];
}

function assertProviderConfigured(provider: PaymentProviderId) {
  const status = getPaymentProvidersStatus().find((p) => p.id === provider);
  if (!status || !status.configured) {
    throw Object.assign(
      new Error(
        `Payment Provider Not Configured: ${provider === 'stripe' ? 'Stripe' : 'Razorpay'} requires server secrets (${
          status?.missingEnvVars.join(', ') || provider
        }) in Settings > Secrets.`
      ),
      {
        status: 503,
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
        provider,
        missingEnvVars: status?.missingEnvVars ?? [],
      }
    );
  }
}

export interface CheckoutInitiationResult {
  provider: PaymentProviderId;
  paymentId: string;
  amountCents: number;
  currency: string;
  checkoutUrl?: string;
  sessionId?: string;
  orderId?: string;
  razorpayKeyId?: string;
}

export interface PaymentProviderAdapter {
  id: PaymentProviderId;
  createCheckout(params: {
    userId: string;
    userEmail: string;
    planId: PlanId;
    planName: string;
    billingCycle: BillingCycle;
    amountCents: number;
    currency: string;
    paymentRecordId: string;
  }): Promise<CheckoutInitiationResult>;
  verifyReturnPayment(params: {
    payment: PaymentRecord;
    payload: Record<string, string>;
  }): Promise<{ verified: boolean; providerPaymentId: string; reason?: string }>;
  refundPayment(params: {
    payment: PaymentRecord;
    reason?: string;
  }): Promise<{ refundId: string }>;
}

const stripeAdapter: PaymentProviderAdapter = {
  id: 'stripe',
  async createCheckout(params) {
    assertProviderConfigured('stripe');
    const secretKey = process.env['STRIPE_SECRET_KEY']!.trim();
    const appUrl = getAppUrl();

    const body = new URLSearchParams({
      mode: 'payment',
      customer_email: params.userEmail,
      success_url: `${appUrl}/#/billing?stripe_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/#/pricing?checkout=canceled`,
      'line_items[0][price_data][currency]': params.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(params.amountCents),
      'line_items[0][price_data][product_data][name]': `ProjectForge AI ${params.planName} (${params.billingCycle})`,
      'line_items[0][quantity]': '1',
      'metadata[userId]': params.userId,
      'metadata[userEmail]': params.userEmail,
      'metadata[planId]': params.planId,
      'metadata[billingCycle]': params.billingCycle,
      'metadata[paymentRecordId]': params.paymentRecordId,
    });

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!resp.ok || !data.id || !data.url) {
      throw Object.assign(
        new Error(data.error?.message || `Stripe Checkout session creation failed (${resp.status})`),
        { status: 502, code: 'STRIPE_CHECKOUT_ERROR' }
      );
    }

    return {
      provider: 'stripe',
      paymentId: params.paymentRecordId,
      amountCents: params.amountCents,
      currency: params.currency,
      sessionId: data.id,
      checkoutUrl: data.url,
    };
  },

  async verifyReturnPayment({ payment, payload }) {
    assertProviderConfigured('stripe');
    const sessionId = payload['sessionId'] || payment.providerOrderOrSessionId;
    const secretKey = process.env['STRIPE_SECRET_KEY']!.trim();

    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
      }
    );

    const session = (await resp.json().catch(() => ({}))) as {
      id?: string;
      payment_status?: string;
      payment_intent?: string;
      amount_total?: number;
      error?: { message?: string };
    };

    if (!resp.ok || !session.id) {
      return {
        verified: false,
        providerPaymentId: '',
        reason: session.error?.message || 'Unable to retrieve Stripe Checkout session.',
      };
    }

    if (session.payment_status !== 'paid') {
      return {
        verified: false,
        providerPaymentId: session.payment_intent || '',
        reason: `Stripe Checkout status is "${session.payment_status || 'unpaid'}", not paid.`,
      };
    }

    if (typeof session.amount_total === 'number' && session.amount_total !== payment.amountCents) {
      return {
        verified: false,
        providerPaymentId: session.payment_intent || '',
        reason: 'Stripe payment amount mismatch against server plan price.',
      };
    }

    return {
      verified: true,
      providerPaymentId:
        typeof session.payment_intent === 'string' && session.payment_intent
          ? session.payment_intent
          : session.id,
    };
  },

  async refundPayment({ payment, reason }) {
    assertProviderConfigured('stripe');
    if (!payment.providerPaymentId) {
      throw Object.assign(new Error('No verified Stripe payment intent ID recorded for refund.'), {
        status: 400,
      });
    }
    const secretKey = process.env['STRIPE_SECRET_KEY']!.trim();
    const params = new URLSearchParams({
      payment_intent: payment.providerPaymentId,
      ...(reason ? { reason: 'requested_by_customer' } : {}),
    });

    const resp = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!resp.ok || !data.id) {
      throw Object.assign(new Error(data.error?.message || 'Stripe refund request failed.'), {
        status: 502,
      });
    }
    return { refundId: data.id };
  },
};

const razorpayAdapter: PaymentProviderAdapter = {
  id: 'razorpay',
  async createCheckout(params) {
    assertProviderConfigured('razorpay');
    const keyId = process.env['RAZORPAY_KEY_ID']!.trim();
    const keySecret = process.env['RAZORPAY_KEY_SECRET']!.trim();
    const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountCents,
        currency: params.currency.toUpperCase(),
        receipt: params.paymentRecordId.slice(0, 40),
        notes: {
          userId: params.userId,
          planId: params.planId,
          billingCycle: params.billingCycle,
          paymentRecordId: params.paymentRecordId,
        },
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      error?: { description?: string };
    };

    if (!resp.ok || !data.id) {
      throw Object.assign(
        new Error(data.error?.description || `Razorpay order creation failed (${resp.status})`),
        { status: 502, code: 'RAZORPAY_ORDER_ERROR' }
      );
    }

    return {
      provider: 'razorpay',
      paymentId: params.paymentRecordId,
      amountCents: params.amountCents,
      currency: params.currency,
      orderId: data.id,
      razorpayKeyId: keyId,
    };
  },

  async verifyReturnPayment({ payment, payload }) {
    assertProviderConfigured('razorpay');
    const keyId = process.env['RAZORPAY_KEY_ID']!.trim();
    const keySecret = process.env['RAZORPAY_KEY_SECRET']!.trim();
    const orderId = payload['razorpay_order_id'] || payment.providerOrderOrSessionId;
    const paymentId = payload['razorpay_payment_id'] || '';
    const signature = payload['razorpay_signature'] || '';

    if (!orderId || !paymentId || !signature) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: 'Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature.',
      };
    }

    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: 'Invalid Razorpay payment signature.',
      };
    }

    // Confirm captured/authorized state directly via Razorpay Payments API
    const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const resp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: authHeader },
    });
    const rzpPayment = (await resp.json().catch(() => ({}))) as {
      status?: string;
      amount?: number;
      error?: { description?: string };
    };

    if (!resp.ok) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: rzpPayment.error?.description || 'Failed to verify Razorpay payment status.',
      };
    }

    if (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: `Razorpay payment status is "${rzpPayment.status}", not captured.`,
      };
    }

    if (typeof rzpPayment.amount === 'number' && rzpPayment.amount !== payment.amountCents) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: 'Razorpay payment amount mismatch.',
      };
    }

    return { verified: true, providerPaymentId: paymentId };
  },

  async refundPayment({ payment, reason }) {
    assertProviderConfigured('razorpay');
    if (!payment.providerPaymentId) {
      throw Object.assign(new Error('No verified Razorpay payment ID recorded for refund.'), {
        status: 400,
      });
    }
    const keyId = process.env['RAZORPAY_KEY_ID']!.trim();
    const keySecret = process.env['RAZORPAY_KEY_SECRET']!.trim();
    const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const resp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.providerPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: payment.amountCents,
          notes: { reason: reason || 'Admin refund' },
        }),
      }
    );

    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      error?: { description?: string };
    };
    if (!resp.ok || !data.id) {
      throw Object.assign(new Error(data.error?.description || 'Razorpay refund failed.'), {
        status: 502,
      });
    }
    return { refundId: data.id };
  },
};

const ADAPTERS: Record<PaymentProviderId, PaymentProviderAdapter> = {
  stripe: stripeAdapter,
  razorpay: razorpayAdapter,
};

export async function initiateCheckout(params: {
  userId: string;
  userEmail: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  provider: PaymentProviderId;
}): Promise<CheckoutInitiationResult> {
  return withBillingWriteAdmission('initiateCheckout', async () => {
    const plan = await getPlanById(params.planId);
    if (plan.id === 'free') {
      throw Object.assign(new Error('Free plan does not require checkout. Use switch-to-free instead.'), {
        status: 400,
      });
    }

    const amountCents =
      params.billingCycle === 'yearly' ? plan.yearlyPriceCents : plan.monthlyPriceCents;
    if (amountCents <= 0) {
      throw Object.assign(new Error('Selected plan requires custom enterprise billing agreement.'), {
        status: 400,
      });
    }

    assertProviderConfigured(params.provider);

    const paymentRecordId = crypto.randomUUID();
    const adapter = ADAPTERS[params.provider];
    const result = await adapter.createCheckout({
      userId: params.userId,
      userEmail: params.userEmail,
      planId: plan.id,
      planName: plan.name,
      billingCycle: params.billingCycle,
      amountCents,
      currency: plan.currency,
      paymentRecordId,
    });

    await getBillingRepository().insertPayment({
      id: paymentRecordId,
      userId: params.userId,
      userEmail: params.userEmail,
      subscriptionId: null,
      planId: plan.id,
      billingCycle: params.billingCycle,
      provider: params.provider,
      providerOrderOrSessionId: result.sessionId || result.orderId || paymentRecordId,
      providerPaymentId: null,
      amountCents,
      currency: plan.currency,
      status: 'created',
      failureReason: null,
      refundedAmountCents: 0,
      refundedAt: null,
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });

    return result;
  });
}

/**
 * Idempotent fulfillment called strictly after server-side payment verification or verified webhook.
 */
async function fulfillVerifiedPayment(params: {
  payment: PaymentRecord;
  providerPaymentId: string;
  eventId?: string;
}): Promise<{ payment: PaymentRecord; subscription: UserSubscriptionRecord; invoice: InvoiceRecord }> {
  return withBillingWriteAdmission('fulfillVerifiedPayment', async () => {
    const repo = getBillingRepository();
    const plan = await getPlanById(params.payment.planId);

    // Idempotency guard: if already succeeded, return existing subscription & invoice
    if (params.payment.status === 'succeeded' && params.payment.subscriptionId) {
      const existingSub = await repo.getSubscriptionById(params.payment.subscriptionId);
      if (existingSub) {
        const existingInv = await issueInvoiceForPayment({
          payment: params.payment,
          subscription: existingSub,
          plan,
        });
        return { payment: params.payment, subscription: existingSub, invoice: existingInv };
      }
    }

    const nowIso = new Date().toISOString();
    const sub = await activatePaidOrVerifiedSubscription({
      userId: params.payment.userId,
      userEmail: params.payment.userEmail,
      planId: params.payment.planId,
      billingCycle: params.payment.billingCycle,
      provider: params.payment.provider,
      providerSubscriptionId: params.providerPaymentId,
    });

    const updatedPayment = await repo.updatePayment(params.payment.id, {
      status: 'succeeded',
      providerPaymentId: params.providerPaymentId,
      verifiedAt: nowIso,
      failureReason: null,
      subscriptionId: sub.id,
    });

    const invoice = await issueInvoiceForPayment({
      payment: updatedPayment,
      subscription: sub,
      plan,
    });

    if (params.eventId) {
      await repo.insertBillingEventIdempotent({
        id: crypto.randomUUID(),
        provider: updatedPayment.provider,
        eventId: params.eventId,
        eventType: 'payment.verified',
        userId: updatedPayment.userId,
        payload: {
          paymentId: updatedPayment.id,
          invoiceNumber: invoice.invoiceNumber,
          planId: plan.id,
        },
        processedAt: nowIso,
      });
    }

    return { payment: updatedPayment, subscription: sub, invoice };
  });
}

export async function verifyClientPaymentReturn(params: {
  userId: string;
  provider: PaymentProviderId;
  orderOrSessionId: string;
  payload: Record<string, string>;
}): Promise<{
  verified: boolean;
  payment: PaymentRecord;
  subscription?: UserSubscriptionRecord;
  invoice?: InvoiceRecord;
  reason?: string;
}> {
  return withBillingWriteAdmission('verifyClientPaymentReturn', async () => {
    const repo = getBillingRepository();
    const payment = await repo.findPaymentByOrderOrSession(params.provider, params.orderOrSessionId);

    if (!payment) {
      throw Object.assign(new Error('Payment session or order not found on server.'), {
        status: 404,
        code: 'PAYMENT_NOT_FOUND',
      });
    }

    if (payment.userId !== params.userId) {
      throw Object.assign(new Error('Forbidden: payment does not belong to signed-in user.'), {
        status: 403,
      });
    }

    if (payment.status === 'succeeded') {
      const fulfilled = await fulfillVerifiedPayment({
        payment,
        providerPaymentId: payment.providerPaymentId || payment.providerOrderOrSessionId,
      });
      return { verified: true, ...fulfilled };
    }

    const adapter = ADAPTERS[params.provider];
    const check = await adapter.verifyReturnPayment({ payment, payload: params.payload });

    if (!check.verified) {
      const failedPayment = await repo.updatePayment(payment.id, {
        status: 'failed',
        failureReason: check.reason || 'Payment verification failed.',
      });
      return { verified: false, payment: failedPayment, reason: failedPayment.failureReason || undefined };
    }

    const fulfilled = await fulfillVerifiedPayment({
      payment,
      providerPaymentId: check.providerPaymentId,
    });
    return { verified: true, ...fulfilled };
  });
}

function verifyStripeWebhookSignature(rawBody: Buffer, sigHeader: string, secret: string): boolean {
  const parts = Object.fromEntries(
    sigHeader.split(',').map((kv) => {
      const idx = kv.indexOf('=');
      return idx > -1 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ['', ''];
    })
  );
  const timestamp = parts['t'];
  const v1 = parts['v1'];
  if (!timestamp || !v1) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`)
    .digest('hex');

  const sigBuf = Buffer.from(v1, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function handleStripeWebhook(rawBody: Buffer, sigHeader: string | undefined) {
  return withBillingWriteAdmission('handleStripeWebhook', async () => {
    const webhookSecret = process.env['STRIPE_WEBHOOK_SECRET']?.trim();
    if (!webhookSecret) {
      throw Object.assign(new Error('STRIPE_WEBHOOK_SECRET is not configured on server.'), {
        status: 503,
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }

    if (!sigHeader || !verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret)) {
      throw Object.assign(new Error('Invalid Stripe webhook signature.'), {
        status: 400,
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
    }

    const event = JSON.parse(rawBody.toString('utf8')) as {
      id: string;
      type: string;
      data?: { object?: Record<string, unknown> };
    };

    const repo = getBillingRepository();
    const existingEvent = await repo.getBillingEventByEventId(event.id);
    if (existingEvent) {
      return { ok: true, idempotent: true, eventId: event.id };
    }

    const obj = event.data?.object ?? {};
    const sessionId = typeof obj['id'] === 'string' ? obj['id'] : '';
    const paymentIntent =
      typeof obj['payment_intent'] === 'string' ? obj['payment_intent'] : sessionId;

    let affectedUserId: string | null = null;

    if (event.type === 'checkout.session.completed') {
      const payment = await repo.findPaymentByOrderOrSession('stripe', sessionId);
      if (payment) {
        affectedUserId = payment.userId;
        await fulfillVerifiedPayment({
          payment,
          providerPaymentId: paymentIntent,
          eventId: event.id,
        });
      }
    } else if (
      event.type === 'checkout.session.expired' ||
      event.type === 'payment_intent.payment_failed'
    ) {
      const payment =
        (sessionId ? await repo.findPaymentByOrderOrSession('stripe', sessionId) : null) ??
        (paymentIntent ? await repo.findPaymentByProviderPaymentId('stripe', paymentIntent) : null);
      if (payment && payment.status !== 'succeeded') {
        affectedUserId = payment.userId;
        await repo.updatePayment(payment.id, {
          status: 'failed',
          failureReason: `Stripe event: ${event.type}`,
        });
      }
    } else if (event.type === 'charge.refunded') {
      const payment = await repo.findPaymentByProviderPaymentId('stripe', paymentIntent);
      if (payment) {
        affectedUserId = payment.userId;
        await repo.updatePayment(payment.id, {
          status: 'refunded',
          refundedAmountCents: payment.amountCents,
          refundedAt: new Date().toISOString(),
        });
        await markInvoiceRefunded(payment.id);
        await downgradeToFreePlan(payment.userId, payment.userEmail);
      }
    }

    await repo.insertBillingEventIdempotent({
      id: crypto.randomUUID(),
      provider: 'stripe',
      eventId: event.id,
      eventType: event.type,
      userId: affectedUserId,
      payload: { objectId: sessionId },
      processedAt: new Date().toISOString(),
    });

    return { ok: true, idempotent: false, eventId: event.id, type: event.type };
  });
}

export async function handleRazorpayWebhook(rawBody: Buffer, sigHeader: string | undefined) {
  return withBillingWriteAdmission('handleRazorpayWebhook', async () => {
    const webhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET']?.trim();
    if (!webhookSecret) {
      throw Object.assign(new Error('RAZORPAY_WEBHOOK_SECRET is not configured on server.'), {
        status: 503,
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }

    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(sigHeader || '', 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (!sigHeader || sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw Object.assign(new Error('Invalid Razorpay webhook signature.'), {
        status: 400,
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
    }

    const payload = JSON.parse(rawBody.toString('utf8')) as {
      event: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; error_description?: string } };
        order?: { entity?: { id?: string } };
      };
    };

    const paymentEntity = payload.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id || payload.payload?.order?.entity?.id || '';
    const paymentId = paymentEntity?.id || '';
    const eventId = `rzp_${payload.event}_${paymentId || orderId}`;

    const repo = getBillingRepository();
    const existingEvent = await repo.getBillingEventByEventId(eventId);
    if (existingEvent) {
      return { ok: true, idempotent: true, eventId };
    }

    const payment = orderId ? await repo.findPaymentByOrderOrSession('razorpay', orderId) : null;

    if (
      (payload.event === 'payment.captured' || payload.event === 'order.paid') &&
      payment &&
      paymentId
    ) {
      await fulfillVerifiedPayment({ payment, providerPaymentId: paymentId, eventId });
    } else if (payload.event === 'payment.failed' && payment && payment.status !== 'succeeded') {
      await repo.updatePayment(payment.id, {
        status: 'failed',
        failureReason: paymentEntity?.error_description || 'Razorpay payment failed.',
      });
    } else if (payload.event === 'refund.processed' && payment) {
      await repo.updatePayment(payment.id, {
        status: 'refunded',
        refundedAmountCents: payment.amountCents,
        refundedAt: new Date().toISOString(),
      });
      await markInvoiceRefunded(payment.id);
      await downgradeToFreePlan(payment.userId, payment.userEmail);
    }

    await repo.insertBillingEventIdempotent({
      id: crypto.randomUUID(),
      provider: 'razorpay',
      eventId,
      eventType: payload.event,
      userId: payment?.userId ?? null,
      payload: { orderId, paymentId },
      processedAt: new Date().toISOString(),
    });

    return { ok: true, idempotent: false, eventId, type: payload.event };
  });
}

export async function issueRefundForPayment(
  paymentId: string,
  reason?: string
): Promise<PaymentRecord> {
  return withBillingWriteAdmission('issueRefundForPayment', async () => {
    const repo = getBillingRepository();
    const payment = await repo.getPaymentById(paymentId);
    if (!payment) {
      throw Object.assign(new Error('Payment record not found.'), { status: 404 });
    }
    if (payment.status !== 'succeeded') {
      throw Object.assign(new Error('Only succeeded verified payments can be refunded.'), {
        status: 400,
      });
    }

    const adapter = ADAPTERS[payment.provider];
    await adapter.refundPayment({ payment, reason });

    const refunded = await repo.updatePayment(payment.id, {
      status: 'refunded',
      refundedAmountCents: payment.amountCents,
      refundedAt: new Date().toISOString(),
    });
    await markInvoiceRefunded(refunded.id);
    await downgradeToFreePlan(refunded.userId, refunded.userEmail);
    return refunded;
  });
}

export async function getUserPayments(userId: string): Promise<PaymentRecord[]> {
  return getBillingRepository().listPayments(userId, 100);
}
