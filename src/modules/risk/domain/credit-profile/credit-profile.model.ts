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

/** Cuánto puede deber un cliente y en cuántas compras a la vez. */
export interface CreditProfileTerms {
  readonly creditLimit: Money;
  readonly maxActivePurchases: number;
}

export interface CustomerLevel extends CreditProfileTerms {
  /** Compras cumplidas que hacen falta para alcanzarlo. */
  readonly completedPurchases: number;
}

export interface LevelPolicy {
  /** Total mínimo para que una compra cumplida cuente. */
  readonly minimumPurchase: Money;
  /** De menor a mayor. */
  readonly levels: readonly CustomerLevel[];
}

/** Cupo que una compra aún ocupa. */
export interface LimitReservation {
  readonly purchaseId: string;
  readonly amount: Money;
}

export interface CreditProfileData extends CreditProfileTerms {
  readonly customerId: string;
  readonly reservations: readonly LimitReservation[];
  /** Compras pagadas sin mora que cuentan para el nivel. */
  readonly completedPurchases: readonly string[];
  readonly blockReason?: BlockReason;
}
