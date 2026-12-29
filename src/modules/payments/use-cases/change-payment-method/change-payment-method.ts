import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  EVENT_BUS,
  type EventBus,
} from '../../../../infrastructure/contracts/event-bus.interface.js';
import {
  NOTIFIER,
  type Notifier,
} from '../../../../infrastructure/contracts/notifier.interface.js';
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
  REFUND_REPOSITORY,
  type RefundRepository,
} from '../../contracts/refund-repository.interface.js';
import { PaymentNotFoundError } from '../../domain/payment/payment.errors.js';
import type { ChargeOutcome } from '../../domain/payment/payment.model.js';
import type { Payment } from '../../domain/payment/payment.js';

export interface ChangePaymentMethodInput {
  readonly reference: string;
  readonly customerId: string;
  readonly method: string;
}

/** Cierra el intento abierto y abre otro, con el mismo medio o con otro. */
@Injectable()
export class ChangePaymentMethod {
  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(PAYMENT_GATEWAYS) private readonly gateways: PaymentGateways,
    @Inject(EXCHANGE_RATES) private readonly exchangeRates: ExchangeRates,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Si no se sabe qué pasó con el intento anterior, no abre otro. */
  async execute(input: ChangePaymentMethodInput): Promise<ChargeOutcome> {
    const gateway = this.gateways.get(input.method);
    const current = await this.findOwn(input);
    if (current.status === 'paid') return { status: 'paid' };

    const exchangeRate =
      gateway.currency === current.amount.currency
        ? undefined
        : await this.exchangeRates.find(
            current.amount.currency,
            gateway.currency,
          );
    const previous = current.openAttempt;
    const previousState =
      previous &&
      (await this.gateways.get(previous.method).closeCharge({
        attemptId: previous.id,
        gatewayCode: previous.gatewayCode,
      }));

    const { alert, ...opened } = await this.unitOfWork.run(async () => {
      const now = this.clock.now();
      const payment = await this.findOwn(input);
      const resolution =
        previous && previousState
          ? payment.resolveAttempt(previous.id, previousState, {
              now,
              refundId: randomUUID(),
            })
          : {};
      if (resolution.refund) await this.refunds.save(resolution.refund);
      if (resolution.confirmed) await this.events.publish(resolution.confirmed);

      const attempt =
        payment.status === 'paid' || payment.openAttempt
          ? undefined
          : payment.startAttempt({
              id: randomUUID(),
              method: input.method,
              exchangeRate,
              startedAt: now,
              expiresAt: new Date(
                now.getTime() +
                  businessRules.payment.attemptWindowMinutes * 60_000,
              ),
            });
      await this.payments.save(payment);
      return { alert: resolution.alert, attempt, status: payment.status };
    });
    if (alert) {
      await this.notifier.notify({
        recipientId: 'admin',
        subject: 'Pago por revisar',
        message: alert,
      });
    }
    const { attempt } = opened;
    if (!attempt) {
      return { status: opened.status === 'paid' ? 'paid' : 'uncertain' };
    }

    const creation = await gateway.createCharge({
      attemptId: attempt.id,
      amount: attempt.charge,
      returnUrl: current.returnUrl,
      expiresAt: attempt.expiresAt,
    });
    return this.unitOfWork.run(async () => {
      const payment = await this.findOwn(input);
      payment.registerCharge(attempt.id, creation);
      await this.payments.save(payment);
      return payment.outcomeOf(attempt.id, this.clock.now());
    });
  }

  private async findOwn({
    reference,
    customerId,
  }: ChangePaymentMethodInput): Promise<Payment> {
    const payment = await this.payments.findByReference(reference);
    if (payment?.customerId !== customerId) throw new PaymentNotFoundError();
    return payment;
  }
}
