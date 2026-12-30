import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import { processInBatches } from '../../../../kernel/batches.js';
import {
  PAYMENT_REPOSITORY,
  type PaymentRepository,
} from '../../contracts/payment-repository.interface.js';
import {
  REFUND_REPOSITORY,
  type RefundRepository,
} from '../../contracts/refund-repository.interface.js';
import type {
  CompletedRefund,
  ConfirmedPayment,
} from './deliver-results.model.js';

/**
 * Respaldo de los eventos: recuerda qué pagos y devoluciones no ha aplicado
 * aún quien los pidió. El fallo de uno no detiene los demás.
 */
@Injectable()
export class DeliverResults {
  private readonly logger = new Logger(DeliverResults.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** `apply` debe llamar a `markPaymentApplied` al terminar. */
  async eachPayment(
    apply: (payment: ConfirmedPayment) => Promise<void>,
  ): Promise<void> {
    await processInBatches(
      (page) => this.payments.findToApply(page),
      (reference) =>
        this.attempt(reference, async () => {
          const payment = await this.payments.findByReference(reference);
          if (payment) await apply({ reference, amount: payment.amount });
        }),
    );
  }

  /** `apply` debe llamar a `markRefundApplied` al terminar. */
  async eachRefund(
    apply: (refund: CompletedRefund) => Promise<void>,
  ): Promise<void> {
    await processInBatches(
      (page) => this.refunds.findToApply(page),
      (refundId) =>
        this.attempt(refundId, async () => {
          const refund = (await this.refunds.findById(refundId))?.toData();
          if (refund) await apply({ ...refund, refundId });
        }),
    );
  }

  async markPaymentApplied(reference: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const payment = await this.payments.findByReference(reference);
      if (payment?.markApplied(this.clock.now())) {
        await this.payments.save(payment);
      }
    });
  }

  async markRefundApplied(refundId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const refund = await this.refunds.findById(refundId);
      if (refund?.markApplied(this.clock.now())) {
        await this.refunds.save(refund);
      }
    });
  }

  private async attempt(
    key: string,
    action: () => Promise<void>,
  ): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.logger.error(`No se pudo aplicar ${key}`, error);
    }
  }
}
