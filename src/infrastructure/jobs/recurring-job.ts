import {
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

const FIRST_RUN_MS = 60_000;

/**
 * Tarea que se repite mientras la aplicación está en marcha, sin solaparse.
 * Empieza un minuto después de arrancar.
 */
export abstract class RecurringJob
  implements OnApplicationBootstrap, OnModuleDestroy
{
  protected readonly intervalMs: number = 60_000;
  private readonly logger = new Logger(this.constructor.name);
  private timer: NodeJS.Timeout | undefined;
  private isRunning = false;

  onApplicationBootstrap(): void {
    this.schedule(FIRST_RUN_MS);
  }

  onModuleDestroy(): void {
    clearTimeout(this.timer);
  }

  async run(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    try {
      await this.execute();
    } catch (error) {
      this.logger.error('Falló la tarea', error);
    } finally {
      this.isRunning = false;
    }
  }

  protected abstract execute(): Promise<void>;

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.schedule(this.intervalMs);
      void this.run();
    }, delayMs);
  }
}
