import type { DomainEvent } from '../../../../kernel/domain-event.js';
import type { Money } from '../../../../kernel/money/money.js';

export const PAYMENT_CONFIRMED = 'payments.payment-confirmed';

/** Se cobró un pago. Se emite una sola vez por referencia. */
export interface PaymentConfirmed extends DomainEvent {
  readonly name: typeof PAYMENT_CONFIRMED;
  readonly reference: string;
  readonly customerId: string;
  readonly method: string;
  /** Monto de la deuda, no el convertido a otra moneda. */
  readonly amount: Money;
}
