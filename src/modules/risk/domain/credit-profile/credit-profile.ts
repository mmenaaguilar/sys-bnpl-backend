import { Money } from '../../../../kernel/money/money.js';
import {
  InvalidLimitReservationError,
  InvalidPurchaseAmountError,
  PurchaseRejectedError,
} from './credit-profile.errors.js';
import type {
  BlockReason,
  CreditProfileData,
  CreditProfileSummary,
  CustomerPolicy,
  RejectionReason,
  ReviewContext,
  RiskAssessment,
} from './credit-profile.model.js';
import { ScoreHistory } from './score-history.js';

const DAY_MS = 86_400_000;

/** Cuánto puede deber un cliente y si puede comprar, según sus puntos. */
export class CreditProfile {
  /** Cupo que ocupa cada compra activa. */
  private readonly reservations: Map<string, Money>;
  private readonly score: ScoreHistory;
  private waitingSince: Date | undefined;
  private blockedBy: BlockReason | undefined;

  private constructor(
    readonly customerId: string,
    private creditLimit: Money,
    data?: CreditProfileData,
  ) {
    this.reservations = new Map(
      data?.reservations.map(({ purchaseId, amount }) => [purchaseId, amount]),
    );
    this.score = new ScoreHistory(data?.movements);
    this.waitingSince = data?.waitingSince;
    this.blockedBy = data?.blockReason;
  }

  static create(customerId: string, policy: CustomerPolicy): CreditProfile {
    return new CreditProfile(customerId, policy.limitLevels[0].creditLimit);
  }

  /** Recupera un perfil guardado. */
  static restore(data: CreditProfileData): CreditProfile {
    return new CreditProfile(data.customerId, data.creditLimit, data);
  }

  /** Solo consulta: no reserva cupo ni guarda la subida que corresponda. */
  assess(amount: Money, context: ReviewContext): RiskAssessment {
    if (amount.isZero()) throw new InvalidPurchaseAmountError();
    const availableLimit = this.availableWithin(
      this.review(context).creditLimit,
    );
    const reason: RejectionReason | undefined =
      this.restriction(context.policy) ??
      (amount.isGreaterThan(availableLimit) ? 'limit-exceeded' : undefined);
    return reason
      ? { approved: false, availableLimit, reason }
      : { approved: true, availableLimit };
  }

  reserveLimit(
    purchaseId: string,
    amount: Money,
    context: ReviewContext,
  ): void {
    if (this.reservations.has(purchaseId)) {
      throw new InvalidLimitReservationError(
        'La compra ya tiene cupo reservado.',
      );
    }
    const assessment = this.assess(amount, context);
    if (!assessment.approved) {
      throw new PurchaseRejectedError(assessment.reason);
    }
    this.applyReview(context);
    this.reservations.set(purchaseId, amount);
  }

  /**
   * La compra deja de estar activa cuando se libera todo su cupo. Liberar una
   * parte es pagar una cuota: la primera vez empieza la espera para subir.
   */
  releaseLimit(purchaseId: string, amount: Money, now: Date): void {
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
    if (remaining.isZero()) {
      this.reservations.delete(purchaseId);
    } else {
      this.reservations.set(purchaseId, remaining);
      this.waitingSince ??= now;
    }
  }

  /** Da puntos por una compra pagada sin mora. Repetirlo no cambia nada. */
  completePurchase(
    purchaseId: string,
    total: Money,
    context: ReviewContext,
  ): void {
    this.applyReview(context);
    this.score.addCompleted(
      purchaseId,
      total,
      context.policy.points,
      context.now,
    );
    this.applyReview(context);
  }

  /** Quita los puntos que dio una compra devuelta. */
  revokePurchase(purchaseId: string, context: ReviewContext): void {
    this.applyReview(context);
    this.score.addReturned(purchaseId, context.now);
    this.applyReview(context);
  }

  /** Resta puntos por una cuota atrasada y reinicia la espera. */
  recordLatePayment(
    purchaseId: string,
    installment: number,
    context: ReviewContext,
  ): void {
    this.applyReview(context);
    const { policy, now } = context;
    if (this.score.addLate(purchaseId, installment, policy.points, now)) {
      this.waitingSince = now;
    }
    this.applyReview(context);
  }

  /** Vuelve a las condiciones de un cliente nuevo. */
  recordLoss(purchaseId: string, context: ReviewContext): void {
    if (this.score.addLoss(purchaseId, context.now)) {
      this.waitingSince = context.now;
    }
    this.applyReview(context);
  }

  /** Si ya estaba bloqueado, queda el motivo más reciente. */
  block(reason: BlockReason): void {
    this.blockedBy = reason;
  }

  unblock(): void {
    this.blockedBy = undefined;
  }

  summary(context: ReviewContext): CreditProfileSummary {
    const { policy, now } = context;
    const { creditLimit, waitingSince } = this.review(context);
    const points = this.score.total;
    const missingPoints = (required: number) => Math.max(0, required - points);
    const nextPurchase = policy.purchaseLevels.find(
      (level) => level.points > points,
    );
    const nextLimit = policy.limitLevels.find((level) =>
      level.creditLimit.isGreaterThan(creditLimit),
    );
    const waitedDays = waitingSince
      ? (now.getTime() - waitingSince.getTime()) / DAY_MS
      : 0;
    return {
      points,
      minimumPurchase: policy.points.minimumPurchase,
      creditLimit,
      availableLimit: this.availableWithin(creditLimit),
      activePurchases: this.reservations.size,
      maxActivePurchases: this.maxActivePurchases(policy),
      restriction: this.restriction(policy),
      nextPurchaseLevel: nextPurchase && {
        maxActivePurchases: nextPurchase.maxActivePurchases,
        missingPoints: missingPoints(nextPurchase.points),
      },
      nextLimitLevel: nextLimit && {
        creditLimit: nextLimit.creditLimit,
        missingPoints: missingPoints(nextLimit.points),
        missingDays: Math.max(0, Math.ceil(policy.limitWaitDays - waitedDays)),
      },
      movements: this.score.movements.toReversed(),
    };
  }

  toData(): CreditProfileData {
    return {
      customerId: this.customerId,
      creditLimit: this.creditLimit,
      waitingSince: this.waitingSince,
      reservations: [...this.reservations].map(([purchaseId, amount]) => ({
        purchaseId,
        amount,
      })),
      movements: this.score.movements,
      blockReason: this.blockedBy,
    };
  }

  /**
   * Cupo que corresponde ahora. Baja sin espera. Sube un nivel por cada
   * espera cumplida, contada desde la subida anterior.
   */
  private review({ policy, now }: ReviewContext): {
    readonly creditLimit: Money;
    readonly waitingSince: Date | undefined;
  } {
    const points = this.score.total;
    const reached = policy.limitLevels.filter(
      (level) => level.points <= points,
    );
    const highest = (reached.at(-1) ?? policy.limitLevels[0]).creditLimit;
    let { creditLimit, waitingSince } = this;
    if (creditLimit.isGreaterThan(highest)) {
      return { creditLimit: highest, waitingSince };
    }
    for (const level of reached) {
      if (!level.creditLimit.isGreaterThan(creditLimit)) continue;
      if (!waitingSince) break;
      const raisedAt = new Date(
        Math.max(
          waitingSince.getTime() + policy.limitWaitDays * DAY_MS,
          this.score.lastChangeAt?.getTime() ?? 0,
        ),
      );
      if (raisedAt > now) break;
      creditLimit = level.creditLimit;
      waitingSince = raisedAt;
    }
    return { creditLimit, waitingSince };
  }

  private applyReview(context: ReviewContext): void {
    const { creditLimit, waitingSince } = this.review(context);
    this.creditLimit = creditLimit;
    this.waitingSince = waitingSince;
  }

  /** Es cero si el cupo bajó y se debe más. */
  private availableWithin(creditLimit: Money): Money {
    const used = Money.sum(
      [...this.reservations.values()],
      creditLimit.currency,
    );
    return used.isGreaterThan(creditLimit)
      ? Money.zero(creditLimit.currency)
      : creditLimit.subtract(used);
  }

  private maxActivePurchases({ purchaseLevels }: CustomerPolicy): number {
    const reached = purchaseLevels.filter(
      ({ points }) => points <= this.score.total,
    );
    return (reached.at(-1) ?? purchaseLevels[0]).maxActivePurchases;
  }

  private restriction(
    policy: CustomerPolicy,
  ): CreditProfileSummary['restriction'] {
    if (this.blockedBy) return 'blocked';
    return this.reservations.size >= this.maxActivePurchases(policy)
      ? 'too-many-active-purchases'
      : undefined;
  }
}
