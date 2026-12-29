import { createHmac, timingSafeEqual } from 'node:crypto';
import { Money } from '../../../../kernel/money/money.js';
import type {
  ChargeQuery,
  ChargeRequest,
  PaymentGateway,
  RefundRequest,
  WebhookReading,
  WebhookRequest,
} from '../../contracts/payment-gateway.interface.js';
import type {
  ChargeCreation,
  ChargeState,
} from '../../domain/payment/payment.model.js';
import type { RefundResult } from '../../domain/refund/refund.model.js';
import { StripeClient } from './stripe.client.js';
import type {
  StripeOptions,
  StripeRefund,
  StripeResponse,
  StripeSession,
} from './stripe.model.js';

const DESCRIPTION = 'Cuota de tu compra en sys-bnpl';

/** Stripe exige que una sesión dure al menos 30 minutos. */
const MINIMUM_SESSION_SECONDS = 30 * 60;

/** Antigüedad máxima de un aviso, para que nadie reenvíe uno viejo. */
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

interface StripeEvent {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly data?: { readonly object?: { client_reference_id?: unknown } };
}

const toSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

/** Traduce la situación de una sesión. */
function toState(session: StripeSession): ChargeState {
  const { id, status, currency, amount_total: cents } = session;
  if (status === 'open') return { status: 'pending' };
  if (status === 'expired') return { status: 'closed' };
  if (status !== 'complete') return { status: 'unknown' };
  if (session.payment_status === 'unpaid') return { status: 'pending' };
  return session.payment_status === 'paid' && cents && currency === 'pen'
    ? {
        status: 'approved',
        gatewayCode: id,
        amount: Money.of(cents, 'PEN'),
      }
    : { status: 'unknown' };
}

function toRefundResult({ id, status }: StripeRefund): RefundResult {
  switch (status) {
    case 'succeeded':
      return { status: 'completed', refundCode: id };
    case 'pending':
    case 'requires_action':
      return { status: 'pending' };
    default:
      return { status: 'rejected', reason: 'Stripe rechazó el reembolso.' };
  }
}

/** Cobra en soles con la página de pago de Stripe Checkout. */
export class StripeGateway implements PaymentGateway {
  readonly method = 'stripe';
  readonly currency = 'PEN';
  private readonly client: StripeClient;

  /** Solo acepta claves de prueba: nunca mueve dinero real. */
  constructor(private readonly options: StripeOptions) {
    if (!options.secretKey.includes('_test_')) {
      throw new Error('STRIPE_SECRET_KEY debe ser una clave de prueba.');
    }
    this.client = new StripeClient(options);
  }

  /**
   * La sesión vence en Stripe después que en sys-bnpl, que la cierra a tiempo
   * con `closeCharge`.
   */
  async createCharge(request: ChargeRequest): Promise<ChargeCreation> {
    const { amount, attemptId, expiresAt, returnUrl } = request;
    const response = await this.client.post<StripeSession>(
      '/v1/checkout/sessions',
      {
        mode: 'payment',
        client_reference_id: attemptId,
        'allowed_payment_method_types[0]': 'card',
        'line_items[0][quantity]': '1',
        'line_items[0][price_data][currency]': 'pen',
        'line_items[0][price_data][unit_amount]': String(amount.cents),
        'line_items[0][price_data][product_data][name]': DESCRIPTION,
        'adaptive_pricing[enabled]': 'false',
        expires_at: String(toSeconds(expiresAt) + MINIMUM_SESSION_SECONDS),
        locale: 'es-419',
        success_url: returnUrl,
        cancel_url: returnUrl,
      },
      attemptId,
    );
    if (response.status === 'error') {
      return { status: 'rejected', reason: 'Stripe no pudo iniciar el pago.' };
    }
    return response.status === 'ok' && response.data.url
      ? {
          status: 'created',
          gatewayCode: response.data.id,
          paymentUrl: response.data.url,
        }
      : { status: 'unknown' };
  }

  async findCharge(query: ChargeQuery): Promise<ChargeState> {
    const found = await this.findSession(query);
    return found.status === 'ok' ? toState(found.data) : this.absence(found);
  }

  /** Stripe se niega a cerrar una sesión pagada: entonces la consulta. */
  async closeCharge(query: ChargeQuery): Promise<ChargeState> {
    if (!query.gatewayCode) return { status: 'not-found' };
    const closed = await this.client.post<StripeSession>(
      `${this.path(query.gatewayCode)}/expire`,
    );
    if (closed.status === 'unknown') return closed;
    return closed.status === 'ok'
      ? toState(closed.data)
      : this.findCharge(query);
  }

  /**
   * Devuelve todo lo cobrado: los reembolsos siempre son completos. Stripe
   * olvida las claves de repetición tras un día, así que antes busca si ya se
   * hizo.
   */
  async refund(request: RefundRequest): Promise<RefundResult> {
    const rejected: RefundResult = {
      status: 'rejected',
      reason: 'Stripe rechazó el reembolso.',
    };
    const session = await this.client.get<StripeSession>(
      this.path(request.chargeCode),
    );
    if (session.status === 'unknown') return session;
    const payment =
      session.status === 'ok' ? session.data.payment_intent : undefined;
    if (!payment) return rejected;

    const search = new URLSearchParams({ payment_intent: payment });
    const previous = await this.client.get<{
      readonly data: readonly StripeRefund[];
    }>(`/v1/refunds?${search}`);
    if (previous.status === 'unknown') return previous;
    if (previous.status === 'error') return rejected;

    const refunds = previous.data.data;
    const active = refunds
      .map(toRefundResult)
      .find(({ status }) => status !== 'rejected');
    if (active) return active;

    const created = await this.client.post<StripeRefund>(
      '/v1/refunds',
      { payment_intent: payment },
      `${request.refundId}:${refunds.length}`,
    );
    if (created.status === 'unknown') return created;
    return created.status === 'ok' ? toRefundResult(created.data) : rejected;
  }

  async readWebhook(request: WebhookRequest): Promise<WebhookReading> {
    const event = this.isSigned(request) && this.parse(request.rawBody);
    if (!event) return { status: 'invalid-signature' };

    const { id, type, data } = event;
    const attemptId = data?.object?.client_reference_id;
    return String(type).startsWith('checkout.session.') &&
      typeof id === 'string' &&
      typeof attemptId === 'string'
      ? { status: 'valid', eventId: id, attemptId }
      : { status: 'ignored' };
  }

  /**
   * Sin su código, el cliente nunca recibió el enlace y no pudo pagar: ese
   * cobro no existe para nosotros.
   */
  private async findSession({
    gatewayCode,
  }: ChargeQuery): Promise<StripeResponse<StripeSession>> {
    return gatewayCode
      ? this.client.get(this.path(gatewayCode))
      : { status: 'error', code: 404 };
  }

  private absence(
    response: Exclude<StripeResponse<unknown>, { status: 'ok' }>,
  ): ChargeState {
    return response.status === 'error' && response.code === 404
      ? { status: 'not-found' }
      : { status: 'unknown' };
  }

  private path(sessionId: string): string {
    return `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`;
  }

  private parse(rawBody: Buffer): StripeEvent | undefined {
    try {
      const event: unknown = JSON.parse(rawBody.toString());
      return event && typeof event === 'object' ? event : undefined;
    } catch {
      return undefined;
    }
  }

  /** Puede traer varias firmas `v1` mientras se cambia el secreto. */
  private isSigned({ headers, rawBody }: WebhookRequest): boolean {
    const { now, webhookSecret } = this.options;
    if (!webhookSecret) return false;

    const parts = new URLSearchParams(
      String(headers['stripe-signature'] ?? '').replace(/\s*,\s*/g, '&'),
    );
    const timestamp = parts.get('t') ?? '';
    const age = Math.abs(toSeconds(now()) - Number(timestamp));
    if (!timestamp || !(age <= WEBHOOK_TOLERANCE_SECONDS)) return false;

    const expected = createHmac('sha256', webhookSecret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    return parts.getAll('v1').some((signature) => {
      const received = Buffer.from(signature, 'hex');
      return (
        received.length === expected.length &&
        timingSafeEqual(received, expected)
      );
    });
  }
}
