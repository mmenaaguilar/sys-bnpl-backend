import { Injectable } from '@nestjs/common';
import { RecurringJob } from '../../../../infrastructure/jobs/recurring-job.js';
import { SalesService } from '../../services/sales/sales.service.js';

/** Envía los avisos a las tiendas: al momento y, como respaldo, cada minuto. */
@Injectable()
export class MerchantsJobs extends RecurringJob {
  private isRequested = false;

  constructor(private readonly merchants: SalesService) {
    super();
  }

  /** Si ya hay un envío en curso, hace otra pasada al terminar. */
  runNow(): Promise<void> {
    this.isRequested = true;
    return this.run();
  }

  protected async execute(): Promise<void> {
    do {
      this.isRequested = false;
      await this.merchants.sendPendingNotices();
    } while (this.isRequested);
  }
}
