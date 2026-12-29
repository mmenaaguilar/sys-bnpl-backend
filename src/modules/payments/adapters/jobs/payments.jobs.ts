import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ProcessRefunds } from '../../use-cases/process-refunds/process-refunds.js';
import { VerifyPendingAttempts } from '../../use-cases/verify-pending-attempts/verify-pending-attempts.js';

const INTERVAL_MS = 60_000;

/** Cada minuto verifica los intentos y envía los reembolsos, sin solaparse. */
@Injectable()
export class PaymentsJobs implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsJobs.name);
  private timer: NodeJS.Timeout | undefined;
  private isRunning = false;

  constructor(
    private readonly verifyPendingAttempts: VerifyPendingAttempts,
    private readonly processRefunds: ProcessRefunds,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async run(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    try {
      await this.verifyPendingAttempts.execute();
      await this.processRefunds.execute();
    } catch (error) {
      this.logger.error('Falló la revisión de pagos', error);
    } finally {
      this.isRunning = false;
    }
  }
}
