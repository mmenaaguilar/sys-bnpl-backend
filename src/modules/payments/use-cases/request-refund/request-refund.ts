import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import {
  PAYMENT_REPOSITORY,
  type PaymentRepository,
} from '../../contracts/payment-repository.interface.js';
import {
  REFUND_REPOSITORY,
  type RefundRepository,
} from '../../contracts/refund-repository.interface.js';
import { PaymentNotFoundError } from '../../domain/payment/payment.errors.js';

export interface RequestRefundInput {
  readonly reference: string;
  readonly reason: string;
}

/**
 * Deja pedido el reembolso completo de un pago; `ProcessRefunds` lo envía.
 * Se une a la unidad de trabajo de quien lo llama. Repetirlo no crea otro.
 */
@Injectable()
export class RequestRefund {
  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute({ reference, reason }: RequestRefundInput): Promise<void> {
    await this.unitOfWork.run(async () => {
      const payment = await this.payments.findByReference(reference);
      if (!payment) throw new PaymentNotFoundError();
      const refund = payment.requestRefund(
        randomUUID(),
        reason,
        this.clock.now(),
      );
      if (!refund) return;
      await this.payments.save(payment);
      await this.refunds.save(refund);
    });
  }
}
