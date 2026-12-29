import { Injectable } from '@nestjs/common';
import { RecurringJob } from '../../../../infrastructure/jobs/recurring-job.js';
import { ApplyInstallmentPayment } from '../../use-cases/apply-installment-payment/apply-installment-payment.js';
import { CancelUnstartedCredits } from '../../use-cases/cancel-unstarted-credits/cancel-unstarted-credits.js';
import { ProcessOverdueCredits } from '../../use-cases/process-overdue-credits/process-overdue-credits.js';
import { RecordRefund } from '../../use-cases/record-refund/record-refund.js';
import { SendReminders } from '../../use-cases/send-reminders/send-reminders.js';

/** Cada minuto pone al día los créditos. Primero aplica los pagos. */
@Injectable()
export class CreditsJobs extends RecurringJob {
  constructor(
    private readonly applyInstallmentPayment: ApplyInstallmentPayment,
    private readonly recordRefund: RecordRefund,
    private readonly cancelUnstartedCredits: CancelUnstartedCredits,
    private readonly processOverdueCredits: ProcessOverdueCredits,
    private readonly sendReminders: SendReminders,
  ) {
    super();
  }

  protected async execute(): Promise<void> {
    await this.applyInstallmentPayment.recoverMissed();
    await this.recordRefund.recoverMissed();
    await this.cancelUnstartedCredits.execute();
    await this.processOverdueCredits.execute();
    await this.sendReminders.execute();
  }
}
