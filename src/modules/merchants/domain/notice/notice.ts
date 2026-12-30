import type { NewNotice, NoticeData } from './notice.model.js';

const MAX_RETRY_MINUTES = 60;

/** Aviso que debe llegar a la tienda sobre un pedido. */
export class Notice {
  private constructor(private data: NoticeData) {}

  static create(notice: NewNotice): Notice {
    return new Notice({
      ...notice,
      failures: 0,
      nextAttemptAt: notice.createdAt,
    });
  }

  /** Recupera un aviso guardado. */
  static restore(data: NoticeData): Notice {
    return new Notice(data);
  }

  get id(): string {
    return this.data.id;
  }

  get merchantId(): string {
    return this.data.merchantId;
  }

  toData(): NoticeData {
    return { ...this.data };
  }

  /** Indica si toca enviarlo ahora. */
  isDue(now: Date, maxFailures: number): boolean {
    const { deliveredAt, failures, nextAttemptAt } = this.data;
    return !deliveredAt && failures < maxFailures && now >= nextAttemptAt;
  }

  markDelivered(now: Date): void {
    this.data = { ...this.data, deliveredAt: now };
  }

  /** Vuelve a empezar los intentos. Devuelve `false` si ya se entregó. */
  restart(now: Date): boolean {
    if (this.data.deliveredAt) return false;
    this.data = { ...this.data, failures: 0, nextAttemptAt: now };
    return true;
  }

  /** Espera 1, 2, 4... minutos antes del próximo intento, hasta una hora. */
  markFailed(now: Date): void {
    const { failures } = this.data;
    const delay = Math.min(2 ** failures, MAX_RETRY_MINUTES);
    this.data = {
      ...this.data,
      failures: failures + 1,
      nextAttemptAt: new Date(now.getTime() + delay * 60_000),
    };
  }
}
