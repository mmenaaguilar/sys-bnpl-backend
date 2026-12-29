import { Inject, Injectable } from '@nestjs/common';
import {
  PAYMENT_REPOSITORY,
  type PaymentRepository,
} from '../../contracts/payment-repository.interface.js';
import {
  REFUND_REPOSITORY,
  type RefundRepository,
} from '../../contracts/refund-repository.interface.js';
import {
  WEBHOOK_REPOSITORY,
  type WebhookRepository,
} from '../../contracts/webhook-repository.interface.js';
import type {
  PaymentHistory,
  PaymentHistoryEntry,
} from './get-payment-history.model.js';

@Injectable()
export class GetPaymentHistory {
  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(WEBHOOK_REPOSITORY) private readonly webhooks: WebhookRepository,
  ) {}

  /** Devuelve `undefined` si el pago no existe o es de otro cliente. */
  async execute(
    reference: string,
    customerId: string,
  ): Promise<PaymentHistory | undefined> {
    const payment = await this.payments.findByReference(reference);
    if (payment?.customerId !== customerId) return undefined;

    const { attempts, status, amount } = payment;
    const received = await Promise.all(
      attempts.map(({ id }) => this.webhooks.findByAttempt(id)),
    );
    const refunds = await this.refunds.findByReference(reference);
    const entries: PaymentHistoryEntry[] = [
      ...attempts.map((attempt) => ({
        type: 'attempt' as const,
        date: attempt.startedAt,
        method: attempt.method,
        status: attempt.status,
        charge: attempt.charge,
        reason: attempt.reason,
      })),
      ...received.flat().map(({ receivedAt, method }) => ({
        type: 'webhook' as const,
        date: receivedAt,
        method,
      })),
      ...refunds.map((refund) => {
        const data = refund.toData();
        return {
          type: 'refund' as const,
          date: data.requestedAt,
          method: data.method,
          status: data.status,
          charge: data.charge,
          reason: data.reason,
        };
      }),
    ];
    return {
      reference,
      status,
      amount,
      hasOpenAttempt: payment.openAttempt !== undefined,
      entries: entries.toSorted(
        (left, right) => left.date.getTime() - right.date.getTime(),
      ),
    };
  }
}
