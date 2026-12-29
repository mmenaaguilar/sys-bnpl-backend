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

export interface PointsPolicy {
  /** Total mínimo para que una compra dé puntos. */
  readonly minimumPurchase: Money;
  readonly amountPerPoint: Money;
  readonly maxPerPurchase: number;
  /** El último se repite en los atrasos siguientes. */
  readonly latePenalties: readonly number[];
  /** Días en que un atraso agrava los siguientes. */
  readonly lateWindowDays: number;
}

export interface PurchaseLevel {
  readonly points: number;
  readonly maxActivePurchases: number;
}

export interface LimitLevel {
  readonly points: number;
  readonly creditLimit: Money;
}

/** Los niveles van de menor a mayor; el primero es el de un cliente nuevo. */
export interface CustomerPolicy {
  readonly points: PointsPolicy;
  readonly purchaseLevels: readonly [PurchaseLevel, ...PurchaseLevel[]];
  readonly limitLevels: readonly [LimitLevel, ...LimitLevel[]];
  readonly limitWaitDays: number;
}

/** Reglas y momento con los que se revisa un perfil. */
export interface ReviewContext {
  readonly policy: CustomerPolicy;
  readonly now: Date;
}

export type ScoreMovementType = 'completed' | 'late' | 'returned' | 'loss';

export interface ScoreMovement {
  readonly type: ScoreMovementType;
  readonly purchaseId: string;
  /** Solo en un atraso. */
  readonly installment?: number;
  /** Lo que cambió el total: negativo si restó. */
  readonly points: number;
  readonly date: Date;
}

/** Cupo que una compra aún ocupa. */
export interface LimitReservation {
  readonly purchaseId: string;
  readonly amount: Money;
}

export interface CreditProfileData {
  readonly customerId: string;
  readonly creditLimit: Money;
  /** Desde cuándo se cuenta la espera para subir el cupo. */
  readonly waitingSince?: Date;
  readonly reservations: readonly LimitReservation[];
  readonly movements: readonly ScoreMovement[];
  readonly blockReason?: BlockReason;
}

/** Lo que un cliente puede ver de su perfil. */
export interface CreditProfileSummary {
  readonly points: number;
  /** Total mínimo para que una compra dé puntos. */
  readonly minimumPurchase: Money;
  readonly creditLimit: Money;
  readonly availableLimit: Money;
  readonly activePurchases: number;
  readonly maxActivePurchases: number;
  /** Por qué no puede comprar, aunque tenga cupo. */
  readonly restriction?: Exclude<RejectionReason, 'limit-exceeded'>;
  /** No existe si ya llegó al tope. */
  readonly nextPurchaseLevel?: {
    readonly maxActivePurchases: number;
    readonly missingPoints: number;
  };
  /** No existe si ya llegó al tope. */
  readonly nextLimitLevel?: {
    readonly creditLimit: Money;
    readonly missingPoints: number;
    readonly missingDays: number;
  };
  /** Del más reciente al más antiguo. */
  readonly movements: readonly ScoreMovement[];
}
