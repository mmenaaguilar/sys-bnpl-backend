import { randomUUID } from 'node:crypto';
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
  PAYMENT_REPOSITORY,
  type PaymentRepository,
} from '../../contracts/payment-repository.interface.js';
import {
  REFUND_REPOSITORY,
  type RefundRepository,
} from '../../contracts/refund-repository.interface.js';
import type { PaymentAttemptData } from '../../domain/payment/payment.model.js';

const SIMULTANEOUS_CHECKS = 5;

/** Consulta los intentos inciertos y cierra los que vencieron. */
@Injectable()
export class VerifyPendingAttempts {
  private readonly logger = new Logger(VerifyPendingAttempts.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(PAYMENT_GATEWAYS) private readonly gateways: PaymentGateways,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** El fallo de un intento no detiene la revisión de los demás. */
  async execute(): Promise<void> {
    await processInBatches(
      (page) => this.payments.findToVerify(this.clock.now(), page),
      async (reference) => {
        try {
          const payment = await this.payments.findByReference(reference);
          const attempt = payment?.openAttempt;
          if (!attempt) return;
          await this.verify(attempt, this.clock.now() >= attempt.expiresAt);
        } catch (error) {
          this.logger.error(`No se pudo verificar el pago ${reference}`, error);
        }
      },
      SIMULTANEOUS_CHECKS,
    );
  }

  /**
   * Consulta ahora el pago de un cliente que volvió de la pasarela. Devuelve
   * `false` si el pago no existe o es de otro.
   */
  async verifyNow(reference: string, customerId: string): Promise<boolean> {
    const now = this.clock.now();
    const { isOwner, attempt } = await this.unitOfWork.run(async () => {
      const payment = await this.payments.findByReference(reference);
      if (payment?.customerId !== customerId) return { isOwner: false };
      const started = payment.startCheck(
        now,
        businessRules.payment.checkIntervalSeconds,
      );
      if (started) await this.payments.save(payment);
      return { isOwner: true, attempt: started };
    });
    if (attempt) await this.verify(attempt, now >= attempt.expiresAt);
    return isOwner;
  }

  /** Si un pago vigente no recibe respuesta, sigue abierto como estaba. */
  private async verify(
    { id, method, gatewayCode, status }: PaymentAttemptData,
    isExpired: boolean,
  ): Promise<void> {
    const gateway = this.gateways.get(method);
    const query = { attemptId: id, gatewayCode };
    const state = isExpired
      ? await gateway.closeCharge(query)
      : await gateway.findCharge(query);
    if (state.status === 'unknown' && !isExpired && status !== 'uncertain') {
      return;
    }

    const alert = await this.unitOfWork.run(async () => {
      const payment = await this.payments.findByAttempt(id);
      if (!payment) return undefined;
      const resolution = payment.resolveAttempt(id, state, {
        now: this.clock.now(),
        refundId: randomUUID(),
      });
      await this.payments.save(payment);
      if (resolution.refund) await this.refunds.save(resolution.refund);
      if (resolution.confirmed) await this.events.publish(resolution.confirmed);
      return resolution.alert;
    });
    if (alert) {
      await this.notifier.notify({
        recipientId: 'admin',
        subject: 'Pago por revisar',
        message: alert,
      });
    }
  }
}
