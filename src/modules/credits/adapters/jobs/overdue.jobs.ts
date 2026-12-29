import { Injectable } from '@nestjs/common';
import { RecurringJob } from '../../../../infrastructure/jobs/recurring-job.js';
import { ProcessOverdueCredits } from '../../use-cases/process-overdue-credits/process-overdue-credits.js';
import { SendReminders } from '../../use-cases/send-reminders/send-reminders.js';

/** Cada hora revisa atrasos y recordatorios, porque las cuotas vencen por día. */
@Injectable()
export class OverdueJobs extends RecurringJob {
  protected override readonly intervalMs = 3_600_000;

  constructor(
    private readonly processOverdueCredits: ProcessOverdueCredits,
    private readonly sendReminders: SendReminders,
  ) {
    super();
  }

  protected async execute(): Promise<void> {
    await this.processOverdueCredits.execute();
    await this.sendReminders.execute();
  }
}
