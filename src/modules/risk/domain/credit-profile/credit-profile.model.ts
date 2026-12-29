import type { Money } from '../../../../kernel/money/money.js';

export type BlockReason = 'overdue' | 'credit-loss';

export type RejectionReason =
  'blocked' | 'too-many-active-purchases' | 'limit-exceeded';

export type RiskAssessment =
  | { readonly approved: true; readonly availableLimit: Money }
  | {
      readonly approved: false;
      readonly availableLimit: Money;
      readonly reason: RejectionReason;
    };

/** Condiciones con las que empieza un cliente nuevo. */
export interface CreditProfileTerms {
  readonly creditLimit: Money;
  readonly maxActivePurchases: number;
}

/** Cupo que una compra aún ocupa. */
export interface LimitReservation {
  readonly purchaseId: string;
  readonly amount: Money;
}

export interface CreditProfileData extends CreditProfileTerms {
  readonly customerId: string;
  readonly reservations: readonly LimitReservation[];
  readonly blockReason?: BlockReason;
}
