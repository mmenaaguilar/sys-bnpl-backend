export const WEBHOOK_REPOSITORY = Symbol('WebhookRepository');

export interface ReceivedWebhook {
  readonly method: string;
  /** Lo asigna la pasarela y es igual si repite el aviso. */
  readonly eventId: string;
  readonly attemptId: string;
  readonly receivedAt: Date;
}

export interface WebhookRepository {
  /** Devuelve `false` si el aviso ya estaba guardado. */
  add(webhook: ReceivedWebhook): Promise<boolean>;
  has(method: string, eventId: string): Promise<boolean>;
  findByAttempt(attemptId: string): Promise<ReceivedWebhook[]>;
}
