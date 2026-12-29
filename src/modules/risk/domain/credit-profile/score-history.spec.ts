import { Money } from '../../../../kernel/money/money.js';
import type { PointsPolicy } from './credit-profile.model.js';
import { ScoreHistory } from './score-history.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const day = (days: number) =>
  new Date(Date.UTC(2026, 0, 1) + days * 86_400_000);

const policy: PointsPolicy = {
  minimumPurchase: pen(100_00),
  amountPerPoint: pen(10_00),
  maxPerPurchase: 30,
  latePenalties: [10, 20, 30],
  lateWindowDays: 365,
};

const pointsFor = (cents: number) => {
  const score = new ScoreHistory();
  score.addCompleted('credit-1', pen(cents), policy, day(0));
  return score.total;
};

/** Empieza con 30 puntos por cada compra indicada. */
const withPurchases = (count: number) => {
  const score = new ScoreHistory();
  for (let index = 0; index < count; index++) {
    score.addCompleted(`credit-${index}`, pen(300_00), policy, day(0));
  }
  return score;
};

describe('ScoreHistory', () => {
  it('da 1 punto por cada S/ 10 completos, hasta 30', () => {
    expect(
      [99_99, 100_00, 159_00, 299_90, 300_00, 600_00].map(pointsFor),
    ).toEqual([0, 10, 15, 29, 30, 30]);
  });

  it('cada compra da puntos una sola vez', () => {
    const score = withPurchases(1);
    score.addCompleted('credit-0', pen(300_00), policy, day(1));

    expect(score.total).toBe(30);
  });

  it('resta 10, 20 y después 30 por cada cuota atrasada', () => {
    const score = withPurchases(5);
    for (const installment of [2, 3, 4]) {
      score.addLate('late-1', installment, policy, day(10));
    }
    score.addLate('late-2', 2, policy, day(20));

    expect(score.movements.slice(5).map(({ points }) => points)).toEqual([
      -10, -20, -30, -30,
    ]);
  });

  it('un atraso de hace 12 meses ya no agrava el siguiente', () => {
    const score = withPurchases(2);
    score.addLate('late-1', 2, policy, day(0));
    score.addLate('late-2', 2, policy, day(364));
    score.addLate('late-3', 2, policy, day(365 + 364));

    expect(score.movements.slice(2).map(({ points }) => points)).toEqual([
      -10, -20, -10,
    ]);
  });

  it('avisar dos veces el mismo atraso resta una sola vez', () => {
    const score = withPurchases(1);

    expect(score.addLate('late-1', 2, policy, day(1))).toBe(true);
    expect(score.addLate('late-1', 2, policy, day(2))).toBe(false);
    expect(score.total).toBe(20);
  });

  it('nunca baja de cero, y el atraso cuenta igual para los siguientes', () => {
    const score = new ScoreHistory();
    score.addLate('late-1', 2, policy, day(0));
    expect(score.total).toBe(0);

    score.addCompleted('credit-1', pen(300_00), policy, day(1));
    score.addLate('late-2', 2, policy, day(2));
    expect(score.total).toBe(10);
  });

  it('una compra con un atraso no da puntos', () => {
    const score = new ScoreHistory();
    score.addLate('credit-1', 2, policy, day(0));
    score.addCompleted('credit-1', pen(300_00), policy, day(1));

    expect(score.total).toBe(0);
  });

  it('una devolución quita solo los puntos que dio esa compra', () => {
    const score = withPurchases(2);
    score.addReturned('credit-0', day(1));
    score.addReturned('credit-0', day(2));
    score.addReturned('sin-puntos', day(2));

    expect(score.total).toBe(30);
    expect(score.movements).toHaveLength(3);
  });

  it('tras una pérdida, devolver una compra anterior no resta de nuevo', () => {
    const score = withPurchases(2);
    score.addLoss('lost-1', day(1));
    expect(score.total).toBe(0);

    score.addCompleted('credit-9', pen(300_00), policy, day(2));
    score.addReturned('credit-0', day(3));
    expect(score.total).toBe(30);
  });
});
