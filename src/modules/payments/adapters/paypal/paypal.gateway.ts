import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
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
import { fromDecimal, toDecimal } from '../decimal-money.js';
import { PaypalClient } from './paypal.client.js';
import type {
  PaypalCapture,
  PaypalOptions,
  PaypalOrder,
  PaypalRefund,
  PaypalResponse,
} from './paypal.model.js';

const DESCRIPTION = 'Cuota de tu compra en sys-bnpl';

/** Cabeceras del aviso que PayPal necesita para comprobar su firma. */
const SIGNATURE_FIELDS = {
  auth_algo: 'paypal-auth-algo',
  cert_url: 'paypal-cert-url',
  transmission_id: 'paypal-transmission-id',
  transmission_sig: 'paypal-transmission-sig',
  transmission_time: 'paypal-transmission-time',
};

interface PaypalEvent {
  readonly id?: unknown;
  readonly resource?: {
    readonly custom_id?: unknown;
    readonly purchase_units?: readonly { readonly custom_id?: unknown }[];
  };
}

const paymentsOf = (order: PaypalOrder) => order.purchase_units?.[0]?.payments;

function toRefundResult({ id, status }: PaypalRefund): RefundResult {
  if (status === 'COMPLETED') return { status: 'completed', refundCode: id };
  return status === 'PENDING'
    ? { status: 'pending' }
    : { status: 'rejected', reason: 'PayPal rechazó el reembolso.' };
}

function toCapturedState(
  orderId: string,
  { status, amount: captured }: PaypalCapture,
): ChargeState {
  switch (status) {
    case 'COMPLETED': {
      const amount = fromDecimal(captured?.value, 'USD');
      return amount && captured?.currency_code === 'USD'
        ? { status: 'approved', gatewayCode: orderId, amount }
        : { status: 'unknown' };
    }
    case 'PENDING':
      return { status: 'pending' };
    case 'DECLINED':
    case 'FAILED':
      return { status: 'rejected', reason: 'PayPal rechazó el pago.' };
    case 'REFUNDED':
    case 'PARTIALLY_REFUNDED':
      return { status: 'closed' };
    default:
      return { status: 'unknown' };
  }
}

/** Traduce la situación de una order. */
function toState(order: PaypalOrder): ChargeState {
  const capture = paymentsOf(order)?.captures?.[0];
  if (capture) return toCapturedState(order.id, capture);
  switch (order.status) {
    case 'CREATED':
    case 'SAVED':
    case 'APPROVED':
    case 'PAYER_ACTION_REQUIRED':
      return { status: 'pending' };
    case 'VOIDED':
      return { status: 'closed' };
    default:
      return { status: 'unknown' };
  }
}

/**
 * Cobra en dólares con la Orders API de PayPal. El cliente solo aprueba: el
 * dinero se mueve cuando capturamos la order, al consultarla.
 */
export class PaypalGateway implements PaymentGateway {
  readonly method = 'paypal';
  readonly currency = 'USD';
  private readonly client: PaypalClient;

  constructor(private readonly options: PaypalOptions) {
    this.client = new PaypalClient(options);
  }

  async createCharge(request: ChargeRequest): Promise<ChargeCreation> {
    const { attemptId, returnUrl } = request;
    const response = await this.client.post<PaypalOrder>(
      '/v2/checkout/orders',
      JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: request.expiresAt.toISOString(),
            custom_id: attemptId,
            description: DESCRIPTION,
            amount: { currency_code: 'USD', value: toDecimal(request.amount) },
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: 'sys-bnpl',
              user_action: 'PAY_NOW',
              shipping_preference: 'NO_SHIPPING',
              payment_method_preference: 'IMMEDIATE_PAYMENT_REQUIRED',
              return_url: returnUrl,
              cancel_url: returnUrl,
            },
          },
        },
      }),
      attemptId,
    );
    if (response.status === 'error') {
      return { status: 'rejected', reason: 'PayPal no pudo iniciar el pago.' };
    }
    const paymentUrl =
      response.status === 'ok' &&
      response.data.links?.find(({ rel }) => rel === 'payer-action')?.href;
    return paymentUrl
      ? { status: 'created', gatewayCode: response.data.id, paymentUrl }
      : { status: 'unknown' };
  }

  /** Si el cliente ya aprobó y el cobro sigue vigente, lo captura. */
  async findCharge(query: ChargeQuery): Promise<ChargeState> {
    const found = await this.findOrder(query);
    if (found.status !== 'ok') return this.absence(found);
    if (found.data.status !== 'APPROVED') return toState(found.data);
    return this.isExpired(found.data)
      ? { status: 'closed' }
      : this.capture(found.data.id);
  }

  /**
   * PayPal no permite cancelar una order, pero sin captura no se cobra. Si el
   * cliente ya había aprobado, se cobra.
   */
  async closeCharge(query: ChargeQuery): Promise<ChargeState> {
    const found = await this.findOrder(query);
    if (found.status !== 'ok') return this.absence(found);
    const isApproved = found.data.status === 'APPROVED';
    const state = isApproved
      ? await this.capture(found.data.id)
      : toState(found.data);
    if (state.status !== 'pending') return state;

    const order = isApproved ? await this.findOrder(query) : found;
    if (order.status !== 'ok') return this.absence(order);
    const isUnderReview = paymentsOf(order.data)?.captures?.length;
    return isUnderReview ? toState(order.data) : { status: 'closed' };
  }

  /** Devuelve todo lo cobrado: los reembolsos siempre son completos. */
  async refund(request: RefundRequest): Promise<RefundResult> {
    const { chargeCode, refundId } = request;
    const order = await this.client.get<PaypalOrder>(this.path(chargeCode));
    if (order.status === 'unknown') return order;

    const payments = order.status === 'ok' ? paymentsOf(order.data) : undefined;
    const previous = payments?.refunds?.[0];
    if (previous) return toRefundResult(previous);
    const capture = payments?.captures?.[0];
    const response = capture
      ? await this.client.post<PaypalRefund>(
          `/v2/payments/captures/${encodeURIComponent(capture.id)}/refund`,
          '{}',
          refundId,
        )
      : undefined;
    if (response?.status === 'unknown') return response;
    return response?.status === 'ok'
      ? toRefundResult(response.data)
      : { status: 'rejected', reason: 'PayPal rechazó el reembolso.' };
  }

  /**
   * PayPal comprueba su propia firma. Si no responde, lanza un error para que
   * repita el aviso.
   */
  async readWebhook(request: WebhookRequest): Promise<WebhookReading> {
    const event = this.parse(request.rawBody);
    if (!event || !(await this.isSigned(request))) {
      return { status: 'invalid-signature' };
    }
    const { id, resource } = event;
    const attemptId =
      resource?.custom_id ?? resource?.purchase_units?.[0]?.custom_id;
    return typeof id === 'string' && typeof attemptId === 'string'
      ? { status: 'valid', eventId: id, attemptId }
      : { status: 'ignored' };
  }

  /**
   * PayPal captura una order una sola vez. Si rechaza la captura, el cliente
   * todavía puede elegir otra tarjeta en el mismo enlace.
   */
  private async capture(orderId: string): Promise<ChargeState> {
    const captured = await this.client.post<PaypalOrder>(
      `${this.path(orderId)}/capture`,
      '{}',
      randomUUID(),
    );
    if (captured.status === 'unknown') return captured;
    if (captured.status === 'ok') return toState(captured.data);

    const order = await this.client.get<PaypalOrder>(this.path(orderId));
    return order.status === 'ok' ? toState(order.data) : this.absence(order);
  }

  /**
   * Sin su código, el cliente nunca recibió el enlace y no pudo aprobar: ese
   * cobro no existe para nosotros.
   */
  private async findOrder({
    gatewayCode,
  }: ChargeQuery): Promise<PaypalResponse<PaypalOrder>> {
    return gatewayCode
      ? this.client.get(this.path(gatewayCode))
      : { status: 'error', code: 404 };
  }

  private absence(
    response: Exclude<PaypalResponse<unknown>, { status: 'ok' }>,
  ): ChargeState {
    return response.status === 'error' && response.code === 404
      ? { status: 'not-found' }
      : { status: 'unknown' };
  }

  private isExpired(order: PaypalOrder): boolean {
    const expiresAt = Date.parse(order.purchase_units?.[0]?.reference_id ?? '');
    return this.options.now().getTime() >= expiresAt;
  }

  private path(orderId: string): string {
    return `/v2/checkout/orders/${encodeURIComponent(orderId)}`;
  }

  private parse(rawBody: Buffer): PaypalEvent | undefined {
    try {
      const event: unknown = JSON.parse(rawBody.toString());
      return event && typeof event === 'object' ? event : undefined;
    } catch {
      return undefined;
    }
  }

  /** Envía el cuerpo exacto recibido: volver a escribirlo cambia la firma. */
  private async isSigned({ headers, rawBody }: WebhookRequest) {
    const { webhookId } = this.options;
    const fields = Object.entries(SIGNATURE_FIELDS).map(
      ([field, header]) => [field, headers[header]] as const,
    );
    if (!webhookId || fields.some(([, value]) => !value)) return false;

    const signature = JSON.stringify({
      ...Object.fromEntries(fields),
      webhook_id: webhookId,
    });
    const response = await this.client.post<{
      readonly verification_status: string;
    }>(
      '/v1/notifications/verify-webhook-signature',
      `${signature.slice(0, -1)},"webhook_event":${rawBody.toString()}}`,
    );
    if (response.status === 'unknown') {
      throw new ServiceUnavailableException('Envía el aviso más tarde.');
    }
    return (
      response.status === 'ok' &&
      response.data.verification_status === 'SUCCESS'
    );
  }
}
