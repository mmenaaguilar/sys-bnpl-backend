import { CurrencyMismatchError } from '../../../../kernel/money/money.errors.js';
import { Money } from '../../../../kernel/money/money.js';
import {
  InvalidLimitReservationError,
  InvalidPurchaseAmountError,
  PurchaseRejectedError,
} from './credit-profile.errors.js';
import { CreditProfile } from './credit-profile.js';
import type { LevelPolicy } from './credit-profile.model.js';

const pen = (cents: number) => Money.of(cents, 'PEN');

const createProfile = (maxActivePurchases = 1) =>
  CreditProfile.create('customer-1', {
    creditLimit: pen(300_00),
    maxActivePurchases,
  });

const policy: LevelPolicy = {
  minimumPurchase: pen(100_00),
  levels: [
    { completedPurchases: 0, maxActivePurchases: 1, creditLimit: pen(300_00) },
    { completedPurchases: 1, maxActivePurchases: 2, creditLimit: pen(500_00) },
    { completedPurchases: 3, maxActivePurchases: 3, creditLimit: pen(800_00) },
  ],
};

describe('CreditProfile', () => {
  it('aprueba una compra igual al límite y rechaza un céntimo más', () => {
    const profile = createProfile();

    expect(profile.assess(pen(300_00)).approved).toBe(true);
    expect(profile.assess(pen(300_01))).toEqual({
      approved: false,
      availableLimit: pen(300_00),
      reason: 'limit-exceeded',
    });
  });

  it('evaluar no reserva cupo', () => {
    const profile = createProfile();
    profile.assess(pen(300_00));

    expect(profile.availableLimit).toEqual(pen(300_00));
    expect(profile.activePurchases).toBe(0);
  });

  it('no permite más compras activas que el máximo', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00));

    expect(profile.assess(pen(50_00))).toMatchObject({
      approved: false,
      reason: 'too-many-active-purchases',
    });
    expect(() => profile.reserveLimit('credit-2', pen(50_00))).toThrow(
      PurchaseRejectedError,
    );
    expect(profile.availableLimit).toEqual(pen(200_00));
  });

  it('suma el cupo de varias compras sin superar el límite', () => {
    const profile = createProfile(3);
    profile.reserveLimit('credit-1', pen(100_00));
    profile.reserveLimit('credit-2', pen(150_00));

    expect(profile.availableLimit).toEqual(pen(50_00));
    expect(() => profile.reserveLimit('credit-3', pen(50_01))).toThrow(
      PurchaseRejectedError,
    );
    profile.reserveLimit('credit-3', pen(50_00));
    expect(profile.availableLimit).toEqual(pen(0));
  });

  it('la compra sigue activa hasta liberar todo su cupo', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00));

    profile.releaseLimit('credit-1', pen(25_00));
    expect(profile.availableLimit).toEqual(pen(225_00));
    expect(profile.activePurchases).toBe(1);

    profile.releaseLimit('credit-1', pen(75_00));
    expect(profile.availableLimit).toEqual(pen(300_00));
    expect(profile.activePurchases).toBe(0);
  });

  it('no reserva dos veces la misma compra ni libera de más', () => {
    const profile = createProfile(2);
    profile.reserveLimit('credit-1', pen(100_00));

    expect(() => profile.reserveLimit('credit-1', pen(100_00))).toThrow(
      InvalidLimitReservationError,
    );
    expect(() => profile.releaseLimit('credit-1', pen(100_01))).toThrow(
      InvalidLimitReservationError,
    );
    expect(() => profile.releaseLimit('credit-2', pen(1))).toThrow(
      InvalidLimitReservationError,
    );
    expect(profile.availableLimit).toEqual(pen(200_00));
  });

  it('un cliente bloqueado no compra, pero su pago libera cupo', () => {
    const profile = createProfile(2);
    profile.reserveLimit('credit-1', pen(100_00));
    profile.block('overdue');

    expect(profile.assess(pen(10_00))).toMatchObject({
      approved: false,
      reason: 'blocked',
    });
    profile.releaseLimit('credit-1', pen(25_00));
    expect(profile.availableLimit).toEqual(pen(225_00));

    profile.unblock();
    expect(profile.assess(pen(10_00)).approved).toBe(true);
  });

  it('conserva el motivo de bloqueo más reciente', () => {
    const profile = createProfile();
    profile.block('overdue');
    profile.block('credit-loss');

    expect(profile.blockReason).toBe('credit-loss');
  });

  it('rechaza montos en cero y otras monedas', () => {
    const profile = createProfile();

    expect(() => profile.assess(pen(0))).toThrow(InvalidPurchaseAmountError);
    expect(() => profile.assess(Money.of(100, 'USD'))).toThrow(
      CurrencyMismatchError,
    );
  });

  it('sube de nivel con 1 y 3 compras cumplidas', () => {
    const profile = createProfile();
    const limits = ['credit-1', 'credit-2', 'credit-3', 'credit-4'].map(
      (purchaseId) => {
        profile.completePurchase(purchaseId, pen(100_00), policy);
        const { creditLimit, maxActivePurchases } = profile.toData();
        return [creditLimit.cents, maxActivePurchases];
      },
    );

    expect(limits).toEqual([
      [500_00, 2],
      [500_00, 2],
      [800_00, 3],
      [800_00, 3],
    ]);
  });

  it('no cuenta compras pequeñas ni la misma dos veces', () => {
    const profile = createProfile();
    profile.completePurchase('credit-1', pen(99_99), policy);
    expect(profile.availableLimit).toEqual(pen(300_00));

    for (let time = 0; time < 3; time++) {
      profile.completePurchase('credit-2', pen(100_00), policy);
    }
    expect(profile.availableLimit).toEqual(pen(500_00));
  });

  it('al devolver una compra cumplida baja de nivel sin tocar las abiertas', () => {
    const profile = createProfile();
    profile.completePurchase('credit-1', pen(100_00), policy);
    profile.reserveLimit('credit-2', pen(250_00));
    profile.reserveLimit('credit-3', pen(250_00));

    profile.revokePurchase('credit-1', policy);
    expect(profile.availableLimit).toEqual(pen(0));
    expect(profile.activePurchases).toBe(2);
    expect(profile.assess(pen(1))).toMatchObject({
      reason: 'too-many-active-purchases',
    });

    profile.releaseLimit('credit-2', pen(250_00));
    profile.releaseLimit('credit-3', pen(250_00));
    expect(profile.availableLimit).toEqual(pen(300_00));
  });

  it('devolver una compra que no contaba no cambia el nivel', () => {
    const profile = createProfile();
    profile.completePurchase('credit-1', pen(100_00), policy);
    profile.revokePurchase('credit-2', policy);

    expect(profile.availableLimit).toEqual(pen(500_00));
  });

  it('subir de nivel no quita un bloqueo', () => {
    const profile = createProfile();
    profile.block('overdue');
    profile.completePurchase('credit-1', pen(100_00), policy);

    expect(profile.assess(pen(10_00))).toMatchObject({ reason: 'blocked' });
  });

  it('se recupera igual a como se guardó', () => {
    const profile = createProfile();
    profile.completePurchase('credit-0', pen(100_00), {
      ...policy,
      levels: policy.levels.slice(0, 1),
    });
    profile.reserveLimit('credit-1', pen(100_00));
    profile.block('overdue');

    const restored = CreditProfile.restore(profile.toData());

    expect(restored.toData()).toEqual(profile.toData());
    expect(restored.availableLimit).toEqual(pen(200_00));
  });
});
