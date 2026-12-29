import { Money } from '../../../../kernel/money/money.js';
import {
  InvalidLimitReservationError,
  InvalidPurchaseAmountError,
  PurchaseRejectedError,
} from './credit-profile.errors.js';
import type {
  BlockReason,
  CreditProfileData,
  CreditProfileTerms,
  LevelPolicy,
  RejectionReason,
  RiskAssessment,
} from './credit-profile.model.js';

/** Cuánto puede deber un cliente y si puede comprar. */
export class CreditProfile {
  /** Cupo que ocupa cada compra activa. */
  private readonly reservations: Map<string, Money>;
  private readonly completedPurchases: Set<string>;
  private blockedBy: BlockReason | undefined;

  private constructor(
    readonly customerId: string,
    private terms: CreditProfileTerms,
    data?: CreditProfileData,
  ) {
    this.reservations = new Map(
      data?.reservations.map(({ purchaseId, amount }) => [purchaseId, amount]),
    );
    this.completedPurchases = new Set(data?.completedPurchases);
    this.blockedBy = data?.blockReason;
  }

  static create(customerId: string, terms: CreditProfileTerms): CreditProfile {
    return new CreditProfile(customerId, terms);
  }

  /** Recupera un perfil guardado. */
  static restore(data: CreditProfileData): CreditProfile {
    return new CreditProfile(data.customerId, data, data);
  }

  get blockReason(): BlockReason | undefined {
    return this.blockedBy;
  }

  get activePurchases(): number {
    return this.reservations.size;
  }

  /** Es cero si el nivel bajó y se debe más que el nuevo límite. */
  get availableLimit(): Money {
    const { creditLimit } = this.terms;
    const used = [...this.reservations.values()].reduce(
      (sum, amount) => sum.add(amount),
      Money.zero(creditLimit.currency),
    );
    return used.isGreaterThan(creditLimit)
      ? Money.zero(creditLimit.currency)
      : creditLimit.subtract(used);
  }

  /** Solo consulta: no reserva cupo. */
  assess(amount: Money): RiskAssessment {
    if (amount.isZero()) throw new InvalidPurchaseAmountError();
    const { availableLimit } = this;
    const reason = this.rejectionReason(amount, availableLimit);
    return reason
      ? { approved: false, availableLimit, reason }
      : { approved: true, availableLimit };
  }

  reserveLimit(purchaseId: string, amount: Money): void {
    if (this.reservations.has(purchaseId)) {
      throw new InvalidLimitReservationError(
        'La compra ya tiene cupo reservado.',
      );
    }
    const assessment = this.assess(amount);
    if (!assessment.approved) {
      throw new PurchaseRejectedError(assessment.reason);
    }
    this.reservations.set(purchaseId, amount);
  }

  /** La compra deja de estar activa cuando se libera todo su cupo. */
  releaseLimit(purchaseId: string, amount: Money): void {
    if (amount.isZero()) throw new InvalidPurchaseAmountError();
    const reserved = this.reservations.get(purchaseId);
    if (!reserved) {
      throw new InvalidLimitReservationError(
        'La compra no tiene cupo reservado.',
      );
    }
    if (amount.isGreaterThan(reserved)) {
      throw new InvalidLimitReservationError(
        'No se puede liberar más cupo del reservado.',
      );
    }
    const remaining = reserved.subtract(amount);
    if (remaining.isZero()) this.reservations.delete(purchaseId);
    else this.reservations.set(purchaseId, remaining);
  }

  /** Cuenta una compra pagada sin mora. Repetirlo no cambia nada. */
  completePurchase(
    purchaseId: string,
    total: Money,
    policy: LevelPolicy,
  ): void {
    if (policy.minimumPurchase.isGreaterThan(total)) return;
    this.completedPurchases.add(purchaseId);
    this.updateLevel(policy);
  }

  /** Deja de contar una compra devuelta, si había contado. */
  revokePurchase(purchaseId: string, policy: LevelPolicy): void {
    if (this.completedPurchases.delete(purchaseId)) this.updateLevel(policy);
  }

  /** Si ya estaba bloqueado, queda el motivo más reciente. */
  block(reason: BlockReason): void {
    this.blockedBy = reason;
  }

  unblock(): void {
    this.blockedBy = undefined;
  }

  toData(): CreditProfileData {
    return {
      customerId: this.customerId,
      creditLimit: this.terms.creditLimit,
      maxActivePurchases: this.terms.maxActivePurchases,
      reservations: [...this.reservations].map(([purchaseId, amount]) => ({
        purchaseId,
        amount,
      })),
      completedPurchases: [...this.completedPurchases],
      blockReason: this.blockedBy,
    };
  }

  private updateLevel({ levels }: LevelPolicy): void {
    const reached = levels
      .filter(
        ({ completedPurchases }) =>
          completedPurchases <= this.completedPurchases.size,
      )
      .at(-1);
    if (reached) this.terms = reached;
  }

  private rejectionReason(
    amount: Money,
    availableLimit: Money,
  ): RejectionReason | undefined {
    if (this.blockedBy) return 'blocked';
    if (this.activePurchases >= this.terms.maxActivePurchases) {
      return 'too-many-active-purchases';
    }
    return amount.isGreaterThan(availableLimit) ? 'limit-exceeded' : undefined;
  }
}
