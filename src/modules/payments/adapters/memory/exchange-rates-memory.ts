import { Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import type { Currency } from '../../../../kernel/money/money.js';
import type { ExchangeRates } from '../../contracts/exchange-rates.interface.js';
import { ExchangeRate } from '../../domain/payment/exchange-rate.js';
import { InvalidExchangeRateError } from '../../domain/payment/payment.errors.js';

/** Empieza con el valor de la configuración. */
@Injectable()
export class ExchangeRatesMemory implements ExchangeRates {
  private readonly rates = [
    ExchangeRate.of('PEN', 'USD', businessRules.payment.penPerUsd),
  ];

  async find(from: Currency, to: Currency): Promise<ExchangeRate> {
    const rate = this.rates.find(
      (candidate) => candidate.from === from && candidate.to === to,
    );
    if (!rate) {
      throw new InvalidExchangeRateError(
        `No hay tipo de cambio de ${from} a ${to}.`,
      );
    }
    return rate;
  }
}
