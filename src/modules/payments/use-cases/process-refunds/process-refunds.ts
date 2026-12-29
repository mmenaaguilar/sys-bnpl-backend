import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { processInBatches } from '../../../../kernel/batches.js';
import {
  PAYMENT_GATEWAYS,
  type PaymentGateways,
} from '../../contracts/payment-gateway.interface.js';
import {
  REFUND_REPOSITORY,
  type RefundRepository,
} from '../../contracts/refund-repository.interface.js';
import {
  REFUND_COMPLETED,
  type RefundCompleted,
} from '../../domain/refund/refund.events.js';
import type { RefundResult } from '../../domain/refund/refund.model.js';
import type { Refund } from '../../domain/refund/refund.js';

const { maxRefundFailures } = businessRules.payment;
const SIMULTANEOUS_REFUNDS = 5;

/** Envía los reembolsos pendientes y reintenta los fallidos. */
@Injectable()
export class ProcessRefunds {
  private readonly logger = new Logger(ProcessRefunds.name);

  constructor(
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(PAYMENT_GATEWAYS) private readonly gateways: PaymentGateways,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** El fallo de un reembolso no detiene los demás. */
  async execute(): Promise<void> {
    await processInBatches(
      (page) => this.refunds.findToSend(maxRefundFailures, page),
      async (id) => {
        try {
          await this.process(id);
        } catch (error) {
          this.logger.error(`No se pudo procesar el reembolso ${id}`, error);
        }
      },
      SIMULTANEOUS_REFUNDS,
    );
  }

  private async process(id: string): Promise<void> {
    const sent = await this.unitOfWork.run(async () => {
      const refund = await this.refunds.findById(id);
      if (!refund?.canBeSent(maxRefundFailures)) return undefined;
      if (refund.toData().status === 'failed') refund.retry();
      refund.send();
      await this.refunds.save(refund);
      return refund.toData();
    });
    if (!sent) return;

    const result = await this.gateways.get(sent.method).refund({
      refundId: id,
      chargeCode: sent.chargeCode,
      amount: sent.charge,
    });
    if (result.status === 'pending') return;

    const isExhausted = await this.unitOfWork.run(async () => {
      const refund = await this.refunds.findById(id);
      if (refund?.toData().status !== 'processing') return false;
      await this.apply(refund, result);
      await this.refunds.save(refund);
      return refund.hasFailedFor(maxRefundFailures);
    });
    if (isExhausted) {
      await this.notifier.notify({
        recipientId: 'admin',
        subject: 'Reembolso fallido',
        message: `El reembolso ${id} falló ${maxRefundFailures} veces y necesita revisión.`,
      });
    }
  }

  private async apply(
    refund: Refund,
    result: Exclude<RefundResult, { status: 'pending' }>,
  ): Promise<void> {
    if (result.status !== 'completed') {
      refund.fail(
        result.status === 'rejected'
          ? result.reason
          : 'La pasarela no respondió.',
      );
      return;
    }
    refund.complete(result.refundCode);
    const { reference, kind, amount } = refund.toData();
    const event: RefundCompleted = {
      name: REFUND_COMPLETED,
      occurredAt: this.clock.now(),
      refundId: refund.id,
      reference,
      kind,
      amount,
    };
    await this.events.publish(event);
  }
}
