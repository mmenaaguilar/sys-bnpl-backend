import type { Money } from '../../../../kernel/money/money.js';

export interface ConfirmedPayment {
  readonly reference: string;
  readonly amount: Money;
}

export interface CompletedRefund {
  readonly refundId: string;
  readonly reference: string;
  readonly amount: Money;
}
