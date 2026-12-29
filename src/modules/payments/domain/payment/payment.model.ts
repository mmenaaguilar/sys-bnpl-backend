import type { Money } from '../../../../kernel/money/money.js';
import type { Refund } from '../refund/refund.js';
import type { ExchangeRate } from './exchange-rate.js';
import type { PaymentConfirmed } from './payment.events.js';

export type PaymentStatus = 'pending' | 'paid';

export type AttemptStatus =
  | 'created'
  | 'processing'
  /** No se sabe si la pasarela cobró. */
  | 'uncertain'
  | 'approved'
  | 'rejected'
  | 'closed';

export interface PaymentAttemptData {
  readonly id: string;
  /** Código del medio de pago, como `simulated`. */
  readonly method: string;
  /** Monto de la deuda que cubre. */
  readonly amount: Money;
  /** Monto que cobra la pasarela, quizá en otra moneda. */
  readonly charge: Money;
  readonly exchangeRate?: ExchangeRate;
  readonly status: AttemptStatus;
  readonly startedAt: Date;
  readonly expiresAt: Date;
  /** Última vez que el cliente pidió consultarlo a la pasarela. */
  readonly checkedAt?: Date;
  readonly gatewayCode?: string;
  readonly paymentUrl?: string;
  readonly reason?: string;
  readonly refundId?: string;
}

export interface NewPayment {
  /** La elige quien pide el cobro y no se repite. */
  readonly reference: string;
  readonly customerId: string;
  readonly amount: Money;
  /** Página a la que la pasarela devuelve al cliente. */
  readonly returnUrl: string;
}

export interface PaymentData extends NewPayment {
  readonly attempts: readonly PaymentAttemptData[];
  /** Intento que pagó. */
  readonly paidBy?: string;
  /** Cuándo lo aplicó quien pidió el cobro. */
  readonly appliedAt?: Date;
}

export interface NewAttempt {
  readonly id: string;
  readonly method: string;
  readonly exchangeRate?: ExchangeRate;
  readonly startedAt: Date;
  readonly expiresAt: Date;
}

/** Respuesta de la pasarela al crear un cobro. */
export type ChargeCreation =
  | {
      readonly status: 'created';
      readonly gatewayCode: string;
      readonly paymentUrl: string;
    }
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'unknown' };

/** Situación de un cobro según la pasarela. */
export type ChargeState =
  | { readonly status: 'pending' }
  | {
      readonly status: 'approved';
      readonly gatewayCode: string;
      readonly amount: Money;
    }
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'closed' }
  | { readonly status: 'not-found' }
  /** La pasarela no respondió. */
  | { readonly status: 'unknown' };

/** Consecuencias de aplicar lo que dijo la pasarela. */
export interface AttemptResolution {
  readonly confirmed?: PaymentConfirmed;
  /** Reembolso de un cobro que no se puede usar. */
  readonly refund?: Refund;
  /** Mensaje para el administrador. */
  readonly alert?: string;
}

/** Lo que debe saber el cliente después de pedir un cobro. */
export type ChargeOutcome =
  | {
      readonly status: 'ready';
      readonly paymentUrl: string;
      readonly expiresAt: Date;
    }
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'uncertain' }
  | { readonly status: 'paid' };
