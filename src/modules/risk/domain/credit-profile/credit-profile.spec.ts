import { CurrencyMismatchError } from '../../../../kernel/money/money.errors.js';
import { Money } from '../../../../kernel/money/money.js';
import {
  InvalidLimitReservationError,
  InvalidPurchaseAmountError,
  PurchaseRejectedError,
} from './credit-profile.errors.js';
import { CreditProfile } from './credit-profile.js';

const pen = (cents: number) => Money.of(cents, 'PEN');

const createProfile = (maxActivePurchases = 1) =>
  CreditProfile.create('customer-1', {
    creditLimit: pen(300_00),
    maxActivePurchases,
  });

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

  it('se recupera igual a como se guardó', () => {
    const profile = createProfile();
    profile.reserveLimit('credit-1', pen(100_00));
    profile.block('overdue');

    const restored = CreditProfile.restore(profile.toData());

    expect(restored.toData()).toEqual(profile.toData());
    expect(restored.availableLimit).toEqual(pen(200_00));
  });
});
