import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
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
  PAYMENT_GATEWAYS,
  type PaymentGateways,
  type WebhookRequest,
} from '../../contracts/payment-gateway.interface.js';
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

export type WebhookResult =
  | 'processed'
  | 'repeated'
  | 'ignored'
  | 'invalid-signature'
  /** La pasarela no respondió: debe enviar el aviso otra vez. */
  | 'retry-later';

/** El aviso solo indica qué cobro consultar: su contenido no prueba el pago. */
@Injectable()
export class ProcessWebhook {
  constructor(
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(WEBHOOK_REPOSITORY) private readonly webhooks: WebhookRepository,
    @Inject(PAYMENT_GATEWAYS) private readonly gateways: PaymentGateways,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(
    method: string,
    request: WebhookRequest,
  ): Promise<WebhookResult> {
    const gateway = this.gateways.get(method);
    const reading = await gateway.readWebhook(request);
    if (reading.status !== 'valid') return reading.status;

    const { eventId, attemptId } = reading;
    if (await this.webhooks.has(method, eventId)) return 'repeated';

    const found = await this.payments.findByAttempt(attemptId);
    const attempt = found?.attempts.find(({ id }) => id === attemptId);
    if (attempt?.method !== method) return 'ignored';

    const state = await gateway.findCharge({
      attemptId,
      gatewayCode: attempt.gatewayCode,
    });
    if (state.status === 'unknown') return 'retry-later';

    const { result, alert } = await this.unitOfWork.run(async () => {
      const now = this.clock.now();
      const isNew = await this.webhooks.add({
        method,
        eventId,
        attemptId,
        receivedAt: now,
      });
      const payment = await this.payments.findByAttempt(attemptId);
      if (!isNew || !payment) return { result: 'repeated' as const };

      const resolution = payment.resolveAttempt(attemptId, state, {
        now,
        refundId: randomUUID(),
      });
      await this.payments.save(payment);
      if (resolution.refund) await this.refunds.save(resolution.refund);
      if (resolution.confirmed) await this.events.publish(resolution.confirmed);
      return { result: 'processed' as const, alert: resolution.alert };
    });
    if (alert) {
      await this.notifier.notify({
        recipientId: 'admin',
        subject: 'Pago por revisar',
        message: alert,
      });
    }
    return result;
  }
}
