import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import {
  EXCHANGE_RATES,
  type ExchangeRates,
} from '../../contracts/exchange-rates.interface.js';
import {
  PAYMENT_GATEWAYS,
  type PaymentGateways,
} from '../../contracts/payment-gateway.interface.js';
import {
  PAYMENT_REPOSITORY,
  type PaymentRepository,
} from '../../contracts/payment-repository.interface.js';
import {
  AttemptInProgressError,
  PaymentNotFoundError,
} from '../../domain/payment/payment.errors.js';
import type { ChargeOutcome } from '../../domain/payment/payment.model.js';
import { Payment } from '../../domain/payment/payment.js';
import type { StartChargeInput } from './start-charge.model.js';

/**
 * Inicia el cobro de una referencia. Llama a la pasarela, así que no debe
 * usarse dentro de una unidad de trabajo.
 */
@Injectable()
export class StartCharge {
  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(PAYMENT_GATEWAYS) private readonly gateways: PaymentGateways,
    @Inject(EXCHANGE_RATES) private readonly exchangeRates: ExchangeRates,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Repetirlo con el mismo medio devuelve el intento abierto. */
  async execute(input: StartChargeInput): Promise<ChargeOutcome> {
    const gateway = this.gateways.get(input.method);
    const exchangeRate =
      gateway.currency === input.amount.currency
        ? undefined
        : await this.exchangeRates.find(
            input.amount.currency,
            gateway.currency,
          );

    const opened = await this.unitOfWork.run(async () => {
      const now = this.clock.now();
      const existing = await this.payments.findByReference(input.reference);
      if (existing && existing.customerId !== input.customerId) {
        throw new PaymentNotFoundError();
      }
      const payment = existing ?? Payment.create(input);
      if (payment.status === 'paid') return { status: 'paid' } as const;

      const { openAttempt } = payment;
      if (openAttempt) {
        if (openAttempt.method !== input.method) {
          throw new AttemptInProgressError();
        }
        return payment.outcomeOf(openAttempt.id, now);
      }

      payment.updateAmount(input.amount);
      const attempt = payment.startAttempt({
        id: randomUUID(),
        method: input.method,
        exchangeRate,
        startedAt: now,
        expiresAt: new Date(
          now.getTime() + businessRules.payment.attemptWindowMinutes * 60_000,
        ),
      });
      await this.payments.save(payment);
      return { attempt, returnUrl: payment.returnUrl };
    });
    if (!('attempt' in opened)) return opened;

    const { attempt, returnUrl } = opened;
    const creation = await gateway.createCharge({
      attemptId: attempt.id,
      amount: attempt.charge,
      returnUrl,
      expiresAt: attempt.expiresAt,
    });

    return this.unitOfWork.run(async () => {
      const payment = await this.payments.findByReference(input.reference);
      if (!payment) throw new PaymentNotFoundError();
      payment.registerCharge(attempt.id, creation);
      await this.payments.save(payment);
      return payment.outcomeOf(attempt.id, this.clock.now());
    });
  }
}
