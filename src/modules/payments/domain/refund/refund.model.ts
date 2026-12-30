import type { Money } from '../../../../kernel/money/money.js';

export type RefundStatus = 'requested' | 'processing' | 'completed' | 'failed';

export type RefundKind =
  /** Lo pidió otro módulo, por ejemplo por una devolución. */
  | 'return'
  /** Cobro duplicado o tardío que nunca se aplicó al pago. */
  | 'unapplied-charge';

export interface NewRefund {
  readonly id: string;
  /** Referencia del pago. */
  readonly reference: string;
  readonly attemptId: string;
  readonly method: string;
  /** Código del cobro original en la pasarela. */
  readonly chargeCode: string;
  /** Monto que devuelve la pasarela, en la moneda del cobro. */
  readonly charge: Money;
  /** Monto equivalente de la deuda. */
  readonly amount: Money;
  readonly kind: RefundKind;
  readonly reason: string;
  readonly requestedAt: Date;
}

export interface RefundData extends NewRefund {
  readonly status: RefundStatus;
  readonly failures: number;
  readonly refundCode?: string;
  readonly failureReason?: string;
  /** Cuándo lo registró quien pidió el reembolso. */
  readonly appliedAt?: Date;
}

/** Respuesta de la pasarela a un reembolso. */
export type RefundResult =
  | { readonly status: 'completed'; readonly refundCode: string }
  | { readonly status: 'pending' }
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'unknown' };
