import { CurrencyMismatchError } from '../../../../kernel/money/money.errors.js';
import { Money } from '../../../../kernel/money/money.js';
import {
  InvalidLimitReservationError,
  InvalidPurchaseAmountError,
  PurchaseRejectedError,
} from './credit-profile.errors.js';
import { CreditProfile } from './credit-profile.js';
import type { CustomerPolicy } from './credit-profile.model.js';

const pen = (cents: number) => Money.of(cents, 'PEN');

const policy: CustomerPolicy = {
  points: {
    minimumPurchase: pen(100_00),
    amountPerPoint: pen(10_00),
    maxPerPurchase: 30,
    latePenalties: [10, 20, 30],
    lateWindowDays: 365,
  },
  purchaseLevels: [
    { points: 0, maxActivePurchases: 1 },
    { points: 10, maxActivePurchases: 2 },
    { points: 60, maxActivePurchases: 3 },
  ],
  limitLevels: [
    { points: 0, creditLimit: pen(300_00) },
    { points: 40, creditLimit: pen(400_00) },
    { points: 100, creditLimit: pen(500_00) },
    { points: 180, creditLimit: pen(600_00) },
  ],
  limitWaitDays: 60,
};

/** Reglas en el día indicado, contado desde el primero de la prueba. */
const day = (days: number) => ({
  policy,
  now: new Date(Date.UTC(2026, 0, 1) + days * 86_400_000),
});

/** Permite varias compras a la vez sin necesitar puntos. */
const allowing = (maxActivePurchases: number) => ({
  ...day(0),
  policy: {
    ...policy,
    purchaseLevels: [{ points: 0, maxActivePurchases }] as const,
  },
});

const createProfile = () => CreditProfile.create('customer-1', policy);

/** Cumple compras de S/ 300 en un mismo día; cada una da 30 puntos. */
const complete = (profile: CreditProfile, days: number, count: number) => {
  for (let index = 0; index < count; index++) {
    const id = `day-${days}-${index}`;
    profile.reserveLimit(id, pen(300_00), day(days));
    profile.releaseLimit(id, pen(75_00), day(days).now);
    profile.releaseLimit(id, pen(225_00), day(days).now);
    profile.completePurchase(id, pen(300_00), day(days));
  }
};

const limitOn = (profile: CreditProfile, days: number) =>
  profile.summary(day(days)).creditLimit.cents;

describe('CreditProfile', () => {
  it('aprueba una compra igual al límite y rechaza un céntimo más', () => {
    const profile = createProfile();

    expect(profile.assess(pen(300_00), day(0)).approved).toBe(true);
    expect(profile.assess(pen(300_01), day(0))).toEqual({
      approved: false,
      availableLimit: pen(300_00),
      reason: 'limit-exceeded',
    });
  });

  it('evaluar no reserva cupo', () => {
    const profile = createProfile();
    profile.assess(pen(300_00), day(0));

    expect(profile.summary(day(0))).toMatchObject({
      availableLimit: pen(300_00),
      activePurchases: 0,
    });
  });

  it('no permite más compras activas que el máximo', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00), day(0));

    expect(profile.assess(pen(50_00), day(0))).toMatchObject({
      approved: false,
      reason: 'too-many-active-purchases',
    });
    expect(() => profile.reserveLimit('credit-2', pen(50_00), day(0))).toThrow(
      PurchaseRejectedError,
    );
    expect(profile.summary(day(0)).availableLimit).toEqual(pen(200_00));
  });

  it('suma el cupo de varias compras sin superar el límite', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00), allowing(3));
    profile.reserveLimit('credit-2', pen(150_00), allowing(3));

    expect(() =>
      profile.reserveLimit('credit-3', pen(50_01), allowing(3)),
    ).toThrow(PurchaseRejectedError);
    profile.reserveLimit('credit-3', pen(50_00), allowing(3));
    expect(profile.summary(day(0)).availableLimit).toEqual(pen(0));
  });

  it('la compra sigue activa hasta liberar todo su cupo', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00), day(0));

    profile.releaseLimit('credit-1', pen(25_00), day(0).now);
    expect(profile.summary(day(0))).toMatchObject({
      availableLimit: pen(225_00),
      activePurchases: 1,
    });

    profile.releaseLimit('credit-1', pen(75_00), day(0).now);
    expect(profile.summary(day(0))).toMatchObject({
      availableLimit: pen(300_00),
      activePurchases: 0,
    });
  });

  it('no reserva dos veces la misma compra ni libera de más', () => {
    const profile = createProfile();
    const { now } = day(0);
    profile.reserveLimit('credit-1', pen(100_00), allowing(2));

    expect(() =>
      profile.reserveLimit('credit-1', pen(100_00), allowing(2)),
    ).toThrow(InvalidLimitReservationError);
    expect(() => profile.releaseLimit('credit-1', pen(100_01), now)).toThrow(
      InvalidLimitReservationError,
    );
    expect(() => profile.releaseLimit('credit-2', pen(1), now)).toThrow(
      InvalidLimitReservationError,
    );
    expect(profile.summary(day(0)).availableLimit).toEqual(pen(200_00));
  });

  it('un cliente bloqueado no compra, pero su pago libera cupo', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00), day(0));
    profile.block('overdue');

    expect(profile.assess(pen(10_00), day(0))).toMatchObject({
      reason: 'blocked',
    });
    expect(profile.summary(day(0)).restriction).toBe('blocked');
    profile.releaseLimit('credit-1', pen(25_00), day(0).now);
    expect(profile.summary(day(0)).availableLimit).toEqual(pen(225_00));

    profile.unblock();
    expect(profile.assess(pen(10_00), allowing(2)).approved).toBe(true);
  });

  it('conserva el motivo de bloqueo más reciente', () => {
    const profile = createProfile();
    profile.block('overdue');
    profile.block('credit-loss');

    expect(profile.toData().blockReason).toBe('credit-loss');
  });

  it('rechaza montos en cero y otras monedas', () => {
    const profile = createProfile();

    expect(() => profile.assess(pen(0), day(0))).toThrow(
      InvalidPurchaseAmountError,
    );
    expect(() => profile.assess(Money.of(100, 'USD'), day(0))).toThrow(
      CurrencyMismatchError,
    );
  });

  it('las compras a la vez suben al momento con 10 y 60 puntos', () => {
    const profile = createProfile();
    const levels = [100_00, 300_00, 190_00, 100_00].map((cents, index) => {
      profile.completePurchase(`credit-${index}`, pen(cents), day(0));
      const { points, maxActivePurchases } = profile.summary(day(0));
      return [points, maxActivePurchases];
    });

    expect(levels).toEqual([
      [10, 2],
      [40, 2],
      [59, 2],
      [69, 3],
    ]);
  });

  it('juntar puntos en un día no sube el cupo hasta el día 60', () => {
    const profile = createProfile();
    complete(profile, 0, 7);

    expect(profile.summary(day(0)).points).toBe(210);
    expect(
      [0, 59, 60, 119, 120, 180, 1000].map((d) => limitOn(profile, d)),
    ).toEqual([300_00, 300_00, 400_00, 400_00, 500_00, 600_00, 600_00]);
  });

  it('esperar no sube el cupo sin los puntos', () => {
    const profile = createProfile();
    complete(profile, 0, 1);

    expect(limitOn(profile, 500)).toBe(300_00);
    complete(profile, 500, 1);
    expect(limitOn(profile, 500)).toBe(400_00);
    complete(profile, 501, 2);
    expect([559, 560].map((d) => limitOn(profile, d))).toEqual([
      400_00, 500_00,
    ]);
  });

  it('la espera no empieza con una compra que se anula sin pagar', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(300_00), day(0));
    profile.releaseLimit('credit-1', pen(300_00), day(0).now);
    complete(profile, 60, 2);

    expect([60, 119, 120].map((d) => limitOn(profile, d))).toEqual([
      300_00, 300_00, 400_00,
    ]);
  });

  it('se puede comprar con el cupo recién subido', () => {
    const profile = createProfile();
    complete(profile, 0, 2);

    expect(profile.assess(pen(400_00), day(59)).approved).toBe(false);
    profile.reserveLimit('credit-1', pen(400_00), day(60));
    expect(profile.toData().creditLimit).toEqual(pen(400_00));
  });

  it('un atraso baja el cupo al momento y reinicia la espera', () => {
    const profile = createProfile();
    complete(profile, 0, 1);
    profile.completePurchase('credit-1', pen(190_00), day(0));
    expect(limitOn(profile, 60)).toBe(400_00);

    profile.recordLatePayment('credit-2', 2, day(70));
    expect(profile.summary(day(70))).toMatchObject({
      points: 39,
      creditLimit: pen(300_00),
      nextLimitLevel: { missingPoints: 1, missingDays: 60 },
    });
    complete(profile, 71, 1);
    expect([129, 130].map((d) => limitOn(profile, d))).toEqual([
      300_00, 400_00,
    ]);
  });

  it('con puntos de sobra, el primer atraso no baja el cupo', () => {
    const profile = createProfile();
    complete(profile, 0, 2);
    profile.recordLatePayment('credit-1', 2, day(60));

    expect(profile.summary(day(60))).toMatchObject({
      points: 50,
      creditLimit: pen(400_00),
    });
  });

  it('una pérdida lo devuelve a las condiciones iniciales', () => {
    const profile = createProfile();
    complete(profile, 0, 7);
    profile.recordLoss('credit-1', day(200));
    profile.recordLoss('credit-1', day(201));

    expect(profile.summary(day(201))).toMatchObject({
      points: 0,
      creditLimit: pen(300_00),
      maxActivePurchases: 1,
    });
    complete(profile, 210, 2);
    expect([259, 260].map((d) => limitOn(profile, d))).toEqual([
      300_00, 400_00,
    ]);
  });

  it('una devolución puede bajar el cupo sin tocar las compras abiertas', () => {
    const profile = createProfile();
    complete(profile, 0, 2);
    profile.reserveLimit('credit-1', pen(200_00), day(60));
    profile.reserveLimit('credit-2', pen(200_00), day(60));
    profile.revokePurchase('day-0-0', day(61));

    expect(profile.summary(day(61))).toMatchObject({
      points: 30,
      creditLimit: pen(300_00),
      availableLimit: pen(0),
      activePurchases: 2,
    });
  });

  it('en el tope no anuncia más niveles', () => {
    const profile = createProfile();
    expect(profile.summary(day(0))).toMatchObject({
      nextPurchaseLevel: { maxActivePurchases: 2, missingPoints: 10 },
      nextLimitLevel: {
        creditLimit: pen(400_00),
        missingPoints: 40,
        missingDays: 60,
      },
    });
    complete(profile, 0, 7);
    const { nextPurchaseLevel, nextLimitLevel } = profile.summary(day(180));

    expect([nextPurchaseLevel, nextLimitLevel]).toEqual([undefined, undefined]);
  });

  it('se recupera igual a como se guardó', () => {
    const profile = createProfile();
    complete(profile, 0, 2);
    profile.reserveLimit('credit-1', pen(100_00), day(60));
    profile.recordLatePayment('credit-1', 2, day(80));
    profile.block('overdue');

    const restored = CreditProfile.restore(profile.toData());
    expect(restored.toData()).toEqual(profile.toData());
    expect(restored.summary(day(90))).toEqual(profile.summary(day(90)));
  });
});
