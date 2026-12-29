import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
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
import { MercadoPagoClient } from './mercado-pago.client.js';
import type {
  MercadoPagoOptions,
  MercadoPagoOrder,
  MercadoPagoResponse,
} from './mercado-pago.model.js';

const TITLE = 'Cuota de tu compra en sys-bnpl';

/** Días hacia atrás en que se busca un cobro sin código. El máximo es 30. */
const SEARCH_DAYS = 29;

const REJECTIONS: Readonly<Record<string, string>> = {
  insufficient_amount: 'Fondos insuficientes.',
  amount_limit_exceeded: 'El monto supera el límite de la tarjeta.',
  bad_filled_card_data: 'Los datos de la tarjeta no son correctos.',
  card_disabled: 'La tarjeta está deshabilitada.',
  required_call_for_authorize: 'Tu banco pide que autorices el pago.',
  rejected_by_issuer: 'Tu banco rechazó el pago.',
};

const toDecimal = ({ cents }: Money) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

function toSoles(decimal: string | undefined): Money | undefined {
  const [, units, fraction = ''] =
    /^(\d+)(?:\.(\d{1,2}))?$/.exec(decimal ?? '') ?? [];
  return units === undefined
    ? undefined
    : Money.of(Number(units) * 100 + Number(fraction.padEnd(2, '0')), 'PEN');
}

/** Traduce la situación de una order. */
function toState(order: MercadoPagoOrder): ChargeState {
  switch (order.status) {
    case 'created':
    case 'action_required':
    case 'processing':
      return { status: 'pending' };
    case 'processed': {
      const amount = toSoles(order.total_paid_amount);
      return amount && (order.currency ?? 'PEN') === 'PEN'
        ? { status: 'approved', gatewayCode: order.id, amount }
        : { status: 'unknown' };
    }
    case 'failed':
      return {
        status: 'rejected',
        reason:
          REJECTIONS[order.status_detail ?? ''] ??
          'Mercado Pago rechazó el pago.',
      };
    case 'canceled':
    case 'expired':
    case 'refunded':
    case 'charged_back':
      return { status: 'closed' };
    default:
      return { status: 'unknown' };
  }
}

/** Cobra en soles con Checkout Pro, mediante la Orders API. */
export class MercadoPagoGateway implements PaymentGateway {
  readonly method = 'mercado-pago';
  readonly currency = 'PEN';
  private readonly client: MercadoPagoClient;

  constructor(private readonly options: MercadoPagoOptions) {
    this.client = new MercadoPagoClient(options);
  }

  async createCharge(request: ChargeRequest): Promise<ChargeCreation> {
    const { attemptId, returnUrl } = request;
    const amount = toDecimal(request.amount);
    const minutes = Math.ceil(
      (request.expiresAt.getTime() - this.options.now().getTime()) / 60_000,
    );
    const response = await this.client.post<MercadoPagoOrder>(
      '/v1/orders',
      attemptId,
      {
        type: 'online',
        processing_mode: 'manual',
        external_reference: attemptId,
        total_amount: amount,
        expiration_time: `PT${Math.max(minutes, 1)}M`,
        payer: { email: this.options.payerEmail },
        items: [{ title: TITLE, quantity: 1, unit_price: amount }],
        config: {
          online: {
            success_url: returnUrl,
            failure_url: returnUrl,
            pending_url: returnUrl,
            ...(returnUrl.startsWith('https:') && { auto_return: 'all' }),
          },
          payment_method: {
            max_installments: 1,
            not_allowed_types: ['ticket', 'atm'],
          },
        },
      },
    );
    if (response.status === 'error' && response.code !== 409) {
      return {
        status: 'rejected',
        reason: 'Mercado Pago no pudo iniciar el pago.',
      };
    }
    if (response.status !== 'ok' || !response.data.checkout_url) {
      return { status: 'unknown' };
    }
    return {
      status: 'created',
      gatewayCode: response.data.id,
      paymentUrl: response.data.checkout_url,
    };
  }

  async findCharge(query: ChargeQuery): Promise<ChargeState> {
    const found = await this.findOrder(query);
    return found.status === 'ok' ? toState(found.data) : this.absence(found);
  }

  async closeCharge(query: ChargeQuery): Promise<ChargeState> {
    const found = await this.findOrder(query);
    if (found.status !== 'ok') return this.absence(found);
    if (!['created', 'action_required'].includes(found.data.status)) {
      return toState(found.data);
    }

    const { id } = found.data;
    const canceled = await this.client.post<MercadoPagoOrder>(
      `${this.path(id)}/cancel`,
      randomUUID(),
    );
    if (canceled.status === 'ok') return toState(canceled.data);
    return this.findCharge({ ...query, gatewayCode: id });
  }

  /** Devuelve todo lo cobrado: los reembolsos siempre son completos. */
  async refund(request: RefundRequest): Promise<RefundResult> {
    const response = await this.client.post<MercadoPagoOrder>(
      `${this.path(request.chargeCode)}/refund`,
      request.refundId,
    );
    if (response.status === 'unknown') return response;

    const refund =
      response.status === 'ok'
        ? response.data.transactions?.refunds?.at(-1)
        : undefined;
    if (refund?.status === 'processed') {
      return { status: 'completed', refundCode: refund.id };
    }

    const order = await this.client.get<MercadoPagoOrder>(
      this.path(request.chargeCode),
    );
    if (order.status === 'unknown') return order;
    if (order.status === 'ok' && order.data.status === 'refunded') {
      const { id, transactions } = order.data;
      return {
        status: 'completed',
        refundCode: transactions?.refunds?.at(-1)?.id ?? id,
      };
    }
    return response.status === 'ok'
      ? { status: 'pending' }
      : { status: 'rejected', reason: 'Mercado Pago rechazó el reembolso.' };
  }

  /**
   * La firma solo cubre el código de la order, así que lo demás se consulta. Si
   * no responde, lanza un error para que Mercado Pago repita el aviso.
   */
  async readWebhook(request: WebhookRequest): Promise<WebhookReading> {
    const notice = this.parse(request.rawBody);
    if (!notice || !this.isSigned(request, notice.orderId)) {
      return { status: 'invalid-signature' };
    }
    if (notice.type !== 'order') return { status: 'ignored' };

    const order = await this.client.get<MercadoPagoOrder>(
      this.path(notice.orderId),
    );
    if (order.status === 'unknown') {
      throw new ServiceUnavailableException('Envía el aviso más tarde.');
    }
    if (order.status === 'error' || !order.data.external_reference) {
      return { status: 'ignored' };
    }
    return {
      status: 'valid',
      eventId: `${order.data.id}:${notice.action}`,
      attemptId: order.data.external_reference,
    };
  }

  /** La búsqueda se actualiza con retraso: solo sirve para hallar el código. */
  private async findOrder({
    attemptId,
    gatewayCode,
  }: ChargeQuery): Promise<MercadoPagoResponse<MercadoPagoOrder>> {
    if (gatewayCode) return this.client.get(this.path(gatewayCode));

    const now = this.options.now();
    const search = new URLSearchParams({
      begin_date: new Date(
        now.getTime() - SEARCH_DAYS * 86_400_000,
      ).toISOString(),
      end_date: now.toISOString(),
      external_reference: attemptId,
    });
    const found = await this.client.get<{
      readonly data?: readonly MercadoPagoOrder[];
    }>(`/v1/orders?${search}`);
    if (found.status !== 'ok') return found;
    const order = found.data.data?.find(
      ({ external_reference }) => external_reference === attemptId,
    );
    return order
      ? this.client.get(this.path(order.id))
      : { status: 'error', code: 404 };
  }

  private absence(
    response: Exclude<MercadoPagoResponse<unknown>, { status: 'ok' }>,
  ): ChargeState {
    return response.status === 'error' && response.code === 404
      ? { status: 'not-found' }
      : { status: 'unknown' };
  }

  private path(orderId: string): string {
    return `/v1/orders/${encodeURIComponent(orderId)}`;
  }

  private parse(rawBody: Buffer) {
    try {
      const body = JSON.parse(rawBody.toString()) as {
        type?: unknown;
        action?: unknown;
        data?: { id?: unknown };
      } | null;
      const orderId = body?.data?.id;
      return typeof orderId === 'string'
        ? { orderId, type: body?.type, action: String(body?.action) }
        : undefined;
    } catch {
      return undefined;
    }
  }

  private isSigned({ headers }: WebhookRequest, orderId: string): boolean {
    const { webhookSecret } = this.options;
    if (!webhookSecret) return false;

    const parts = new URLSearchParams(
      String(headers['x-signature'] ?? '').replace(/\s*,\s*/g, '&'),
    );
    const requestId = headers['x-request-id'];
    const manifest = [
      `id:${orderId.toLowerCase()};`,
      requestId ? `request-id:${String(requestId)};` : '',
      `ts:${parts.get('ts') ?? ''};`,
    ].join('');
    const expected = createHmac('sha256', webhookSecret)
      .update(manifest)
      .digest();
    const received = Buffer.from(parts.get('v1') ?? '', 'hex');
    return (
      received.length === expected.length && timingSafeEqual(received, expected)
    );
  }
}
