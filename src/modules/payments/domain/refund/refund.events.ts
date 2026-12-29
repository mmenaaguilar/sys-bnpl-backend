import type { DomainEvent } from '../../../../kernel/domain-event.js';
import type { Money } from '../../../../kernel/money/money.js';
import type { RefundKind } from './refund.model.js';

export const REFUND_COMPLETED = 'payments.refund-completed';

/** El cliente recuperó su dinero. */
export interface RefundCompleted extends DomainEvent {
  readonly name: typeof REFUND_COMPLETED;
  readonly refundId: string;
  readonly reference: string;
  readonly kind: RefundKind;
  readonly amount: Money;
}
