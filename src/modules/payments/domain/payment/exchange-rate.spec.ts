import { Money } from '../../../../kernel/money/money.js';
import { ExchangeRate } from './exchange-rate.js';
import { InvalidExchangeRateError } from './payment.errors.js';

const rate = ExchangeRate.of('PEN', 'USD', 3_7500);

describe('ExchangeRate', () => {
  it.each([
    [75_00, 20_00],
    [100_00, 26_67],
    [1, 1],
  ])('convierte %s céntimos de sol en %s de dólar', (soles, dollars) => {
    expect(rate.convert(Money.of(soles, 'PEN'))).toEqual(
      Money.of(dollars, 'USD'),
    );
  });

  it('no convierte un monto en otra moneda', () => {
    expect(() => rate.convert(Money.of(100, 'USD'))).toThrow(
      InvalidExchangeRateError,
    );
  });

  it.each([0, -1, 3.75])('rechaza el valor %s', (value) => {
    expect(() => ExchangeRate.of('PEN', 'USD', value)).toThrow(
      InvalidExchangeRateError,
    );
  });
});
