import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  EVENT_BUS,
  type EventBus,
} from '../../../../infrastructure/contracts/event-bus.interface.js';
import {
  PAYMENT_CONFIRMED,
  type PaymentConfirmed,
  REFUND_COMPLETED,
  type RefundCompleted,
} from '../../../payments/index.js';
import { ApplyInstallmentPayment } from '../../use-cases/apply-installment-payment/apply-installment-payment.js';
import { RecordRefund } from '../../use-cases/record-refund/record-refund.js';

/** Reacciona a lo que confirma `payments`. */
@Injectable()
export class CreditsListener implements OnModuleInit {
  constructor(
    @Inject(EVENT_BUS) private readonly events: EventBus,
    private readonly applyInstallmentPayment: ApplyInstallmentPayment,
    private readonly recordRefund: RecordRefund,
  ) {}

  /** Un cobro que nunca se aplicó no se contabilizó, así que su reembolso tampoco. */
  onModuleInit(): void {
    this.events.subscribe<PaymentConfirmed>(PAYMENT_CONFIRMED, (event) =>
      this.applyInstallmentPayment.execute(event),
    );
    this.events.subscribe<RefundCompleted>(REFUND_COMPLETED, async (event) => {
      if (event.kind === 'return') {
        await this.recordRefund.execute(event.reference, event.amount);
      }
    });
  }
}
