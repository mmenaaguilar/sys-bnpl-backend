import { CurrencyMismatchError, InvalidMoneyError } from './money.errors.js';
import { Money } from './money.js';

const cents = (parts: Money[]) => parts.map((part) => part.cents);

describe('Money', () => {
  it.each([-1, 10.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    'rechaza %s céntimos',
    (value) => {
      expect(() => Money.of(value, 'PEN')).toThrow(InvalidMoneyError);
    },
  );

  it('suma y resta sin modificar los montos originales', () => {
    const ten = Money.of(10_00, 'PEN');
    const three = Money.of(3_00, 'PEN');

    expect(ten.add(three).cents).toBe(13_00);
    expect(ten.subtract(three).cents).toBe(7_00);
    expect(ten.cents).toBe(10_00);
  });

  it('suma una lista, también vacía', () => {
    const amounts = [Money.of(10_00, 'PEN'), Money.of(5_50, 'PEN')];

    expect(Money.sum(amounts, 'PEN').cents).toBe(15_50);
    expect(Money.sum([], 'PEN').isZero()).toBe(true);
  });

  it('no permite un resultado negativo', () => {
    expect(() => Money.of(1, 'PEN').subtract(Money.of(2, 'PEN'))).toThrow(
      InvalidMoneyError,
    );
  });

  it('no mezcla monedas', () => {
    const soles = Money.of(100, 'PEN');
    const dollars = Money.of(100, 'USD');

    expect(() => soles.add(dollars)).toThrow(CurrencyMismatchError);
    expect(() => soles.subtract(dollars)).toThrow(CurrencyMismatchError);
    expect(() => soles.isGreaterThan(dollars)).toThrow(CurrencyMismatchError);
    expect(soles.equals(dollars)).toBe(false);
  });

  it('calcula un porcentaje redondeado al céntimo', () => {
    expect(Money.of(300_00, 'PEN').percentage(8).cents).toBe(24_00);
    expect(Money.of(99, 'PEN').percentage(8).cents).toBe(8);
    expect(() => Money.of(100, 'PEN').percentage(-1)).toThrow(
      InvalidMoneyError,
    );
    expect(() => Money.of(100, 'PEN').percentage(1.5)).toThrow(
      InvalidMoneyError,
    );
  });

  it('divide S/ 100 en 3 partes que suman exactamente S/ 100', () => {
    expect(cents(Money.of(100_00, 'PEN').split(3))).toEqual([
      33_33, 33_33, 33_34,
    ]);
  });

  it('divide montos menores que el número de partes', () => {
    expect(cents(Money.of(2, 'PEN').split(4))).toEqual([0, 0, 0, 2]);
  });

  it.each([0, -1, 1.5])('no divide en %s partes', (parts) => {
    expect(() => Money.of(100, 'PEN').split(parts)).toThrow(InvalidMoneyError);
  });
});
