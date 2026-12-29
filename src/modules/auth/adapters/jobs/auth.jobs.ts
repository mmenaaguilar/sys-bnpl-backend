import { Injectable } from '@nestjs/common';
import { RecurringJob } from '../../../../infrastructure/jobs/recurring-job.js';
import { AuthService } from '../../auth.service.js';

/** Cada hora borra sesiones, códigos e intentos que ya no sirven. */
@Injectable()
export class AuthJobs extends RecurringJob {
  protected override readonly intervalMs = 3_600_000;

  constructor(private readonly auth: AuthService) {
    super();
  }

  protected async execute(): Promise<void> {
    await this.auth.deleteExpired();
  }
}
