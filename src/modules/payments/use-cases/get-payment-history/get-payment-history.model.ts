import type { Money } from '../../../../kernel/money/money.js';
import type {
  AttemptStatus,
  PaymentStatus,
} from '../../domain/payment/payment.model.js';
import type { RefundStatus } from '../../domain/refund/refund.model.js';

export type PaymentHistoryEntry =
  | {
      readonly type: 'attempt';
      readonly date: Date;
      readonly method: string;
      readonly status: AttemptStatus;
      readonly charge: Money;
      readonly reason?: string;
    }
  | {
      readonly type: 'webhook';
      readonly date: Date;
      readonly method: string;
    }
  | {
      readonly type: 'refund';
      readonly date: Date;
      readonly method: string;
      readonly status: RefundStatus;
      readonly charge: Money;
      readonly reason: string;
    };

export interface PaymentHistory {
  readonly reference: string;
  readonly status: PaymentStatus;
  readonly amount: Money;
  /** Hay un intento sin resultado definitivo. */
  readonly hasOpenAttempt: boolean;
  readonly entries: readonly PaymentHistoryEntry[];
}
