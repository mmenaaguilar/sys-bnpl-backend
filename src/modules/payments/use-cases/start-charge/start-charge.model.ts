import type { NewPayment } from '../../domain/payment/payment.model.js';

export interface StartChargeInput extends NewPayment {
  /** Código del medio de pago elegido. */
  readonly method: string;
}
