import { Injectable } from '@nestjs/common';
import { RecurringJob } from '../../../../infrastructure/jobs/recurring-job.js';
import { ApplyInstallmentPayment } from '../../use-cases/apply-installment-payment/apply-installment-payment.js';
import { CancelUnstartedCredits } from '../../use-cases/cancel-unstarted-credits/cancel-unstarted-credits.js';
import { RecordRefund } from '../../use-cases/record-refund/record-refund.js';

/** Cada minuto aplica los pagos que falten y anula las compras sin iniciar. */
@Injectable()
export class CreditsJobs extends RecurringJob {
  constructor(
    private readonly applyInstallmentPayment: ApplyInstallmentPayment,
    private readonly recordRefund: RecordRefund,
    private readonly cancelUnstartedCredits: CancelUnstartedCredits,
  ) {
    super();
  }

  protected async execute(): Promise<void> {
    await this.applyInstallmentPayment.recoverMissed();
    await this.recordRefund.recoverMissed();
    await this.cancelUnstartedCredits.execute();
  }
}
