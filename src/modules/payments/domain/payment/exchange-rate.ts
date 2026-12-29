import { type Currency, Money } from '../../../../kernel/money/money.js';
import { InvalidExchangeRateError } from './payment.errors.js';

const SCALE = 10_000;

/** Tipo de cambio en diezmilésimas: 3.75 soles por dólar es 3_7500. */
export class ExchangeRate {
  private constructor(
    readonly from: Currency,
    readonly to: Currency,
    readonly value: number,
  ) {
    Object.freeze(this);
  }

  /** `value` indica cuántas unidades de `from` cuesta una de `to`. */
  static of(from: Currency, to: Currency, value: number): ExchangeRate {
    if (from === to || !Number.isSafeInteger(value) || value <= 0) {
      throw new InvalidExchangeRateError('El tipo de cambio no es válido.');
    }
    return new ExchangeRate(from, to, value);
  }

  /** Redondea al céntimo más cercano, con un mínimo de un céntimo. */
  convert(amount: Money): Money {
    if (amount.currency !== this.from) {
      throw new InvalidExchangeRateError(
        `El tipo de cambio no convierte montos en ${amount.currency}.`,
      );
    }
    const cents = Math.round((amount.cents * SCALE) / this.value);
    return Money.of(Math.max(cents, 1), this.to);
  }
}
