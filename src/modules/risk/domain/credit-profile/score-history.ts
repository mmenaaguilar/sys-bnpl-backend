import type { Money } from '../../../../kernel/money/money.js';
import type { PointsPolicy, ScoreMovement } from './credit-profile.model.js';

const DAY_MS = 86_400_000;

/** Puntos de un cliente y por qué cambiaron. Solo lo modifica `CreditProfile`. */
export class ScoreHistory {
  private readonly list: ScoreMovement[];

  constructor(movements: readonly ScoreMovement[] = []) {
    this.list = [...movements];
  }

  get movements(): readonly ScoreMovement[] {
    return [...this.list];
  }

  /** Nunca es negativo. */
  get total(): number {
    return this.list.reduce((sum, { points }) => sum + points, 0);
  }

  get lastChangeAt(): Date | undefined {
    return this.list.at(-1)?.date;
  }

  /** Suma puntos salvo que la compra sea pequeña o haya tenido atrasos. */
  addCompleted(
    purchaseId: string,
    total: Money,
    policy: PointsPolicy,
    date: Date,
  ): void {
    if (
      policy.minimumPurchase.isGreaterThan(total) ||
      this.has('completed', purchaseId) ||
      this.has('late', purchaseId)
    ) {
      return;
    }
    const earned = Math.floor(total.cents / policy.amountPerPoint.cents);
    this.list.push({
      type: 'completed',
      purchaseId,
      points: Math.min(earned, policy.maxPerPurchase),
      date,
    });
  }

  /** Resta más si hubo otros atrasos recientes. Indica si es nuevo. */
  addLate(
    purchaseId: string,
    installment: number,
    policy: PointsPolicy,
    date: Date,
  ): boolean {
    if (this.has('late', purchaseId, installment)) return false;
    const since = date.getTime() - policy.lateWindowDays * DAY_MS;
    const recent = this.list.filter(
      (movement) => movement.type === 'late' && movement.date.getTime() > since,
    ).length;
    const penalty =
      policy.latePenalties[recent] ?? policy.latePenalties.at(-1) ?? 0;
    this.list.push({
      type: 'late',
      purchaseId,
      installment,
      points: this.deduction(penalty),
      date,
    });
    return true;
  }

  /** Quita los puntos que dio la compra, si no se perdieron ya. */
  addReturned(purchaseId: string, date: Date): void {
    if (this.has('returned', purchaseId)) return;
    const lastLoss = this.list.map(({ type }) => type).lastIndexOf('loss');
    const earned = this.list
      .slice(lastLoss + 1)
      .find(
        (movement) =>
          movement.type === 'completed' && movement.purchaseId === purchaseId,
      );
    if (!earned) return;
    this.list.push({
      type: 'returned',
      purchaseId,
      points: this.deduction(earned.points),
      date,
    });
  }

  /** Deja el total en cero. Indica si es nuevo. */
  addLoss(purchaseId: string, date: Date): boolean {
    if (this.has('loss', purchaseId)) return false;
    this.list.push({
      type: 'loss',
      purchaseId,
      points: this.deduction(this.total),
      date,
    });
    return true;
  }

  private deduction(points: number): number {
    return 0 - Math.min(points, this.total);
  }

  private has(
    type: ScoreMovement['type'],
    purchaseId: string,
    installment?: number,
  ): boolean {
    return this.list.some(
      (movement) =>
        movement.type === type &&
        movement.purchaseId === purchaseId &&
        (installment === undefined || movement.installment === installment),
    );
  }
}
