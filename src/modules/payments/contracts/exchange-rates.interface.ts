import type { Currency } from '../../../kernel/money/money.js';
import type { ExchangeRate } from '../domain/payment/exchange-rate.js';

export const EXCHANGE_RATES = Symbol('ExchangeRates');

export interface ExchangeRates {
  /** Falla si no hay un tipo de cambio entre esas monedas. */
  find(from: Currency, to: Currency): Promise<ExchangeRate>;
}
