import { Injectable } from '@nestjs/common';
import { RecurringJob } from '../../../../infrastructure/jobs/recurring-job.js';
import { MerchantsService } from '../../merchants.service.js';

/** Cada minuto envía los avisos pendientes a las tiendas. */
@Injectable()
export class MerchantsJobs extends RecurringJob {
  constructor(private readonly merchants: MerchantsService) {
    super();
  }

  protected execute(): Promise<void> {
    return this.merchants.sendPendingNotices();
  }
}
