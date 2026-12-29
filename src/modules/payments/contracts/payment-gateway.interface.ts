import type { Currency, Money } from '../../../kernel/money/money.js';
import type {
  ChargeCreation,
  ChargeState,
} from '../domain/payment/payment.model.js';
import type { RefundResult } from '../domain/refund/refund.model.js';

export const PAYMENT_GATEWAYS = Symbol('PaymentGateways');

export interface ChargeRequest {
  /** Identifica el cobro: repetirlo no crea otro. */
  readonly attemptId: string;
  readonly amount: Money;
  readonly returnUrl: string;
  readonly expiresAt: Date;
}

export interface ChargeQuery {
  readonly attemptId: string;
  /** Falta si la pasarela no respondió al crear el cobro. */
  readonly gatewayCode?: string;
}

export interface RefundRequest {
  /** Identifica el reembolso: repetirlo no devuelve dos veces. */
  readonly refundId: string;
  readonly chargeCode: string;
  readonly amount: Money;
}

export interface WebhookRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  /** Cuerpo exacto recibido, porque la firma se calcula sobre él. */
  readonly rawBody: Buffer;
}

export type WebhookReading =
  | {
      readonly status: 'valid';
      readonly eventId: string;
      readonly attemptId: string;
    }
  /** Aviso auténtico que no trata de un cobro. */
  | { readonly status: 'ignored' }
  | { readonly status: 'invalid-signature' };

/**
 * Pasarela de pago externa. Si no responde, devuelve `unknown` en lugar de
 * lanzar un error, porque el cobro pudo haberse hecho.
 */
export interface PaymentGateway {
  readonly method: string;
  /** Moneda en la que cobra. */
  readonly currency: Currency;
  createCharge(request: ChargeRequest): Promise<ChargeCreation>;
  findCharge(query: ChargeQuery): Promise<ChargeState>;
  /** Impide que se pague y devuelve cómo quedó. Si ya se cobró, lo indica. */
  closeCharge(query: ChargeQuery): Promise<ChargeState>;
  refund(request: RefundRequest): Promise<RefundResult>;
  readWebhook(request: WebhookRequest): Promise<WebhookReading>;
}

/** Medios de pago disponibles. */
export interface PaymentGateways {
  /** Códigos de los medios disponibles. */
  list(): readonly string[];
  /** Falla si el medio no está disponible. */
  get(method: string): PaymentGateway;
}
