import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import type {
  ReceivedWebhook,
  WebhookRepository,
} from '../../contracts/webhook-repository.interface.js';

interface WebhookRow {
  readonly method: string;
  readonly event_id: string;
  readonly attempt_id: string;
  readonly received_at: Date;
}

export class WebhookPostgresRepository implements WebhookRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async add(webhook: ReceivedWebhook): Promise<boolean> {
    const { method, eventId, attemptId, receivedAt } = webhook;
    const added = await this.database.query(
      `INSERT INTO payments.webhooks (method, event_id, attempt_id, received_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING RETURNING event_id`,
      [method, eventId, attemptId, receivedAt],
    );
    return added.length > 0;
  }

  async has(method: string, eventId: string): Promise<boolean> {
    const found = await this.database.query(
      'SELECT 1 FROM payments.webhooks WHERE method = $1 AND event_id = $2',
      [method, eventId],
    );
    return found.length > 0;
  }

  async findByAttempt(attemptId: string): Promise<ReceivedWebhook[]> {
    const rows = await this.database.query<WebhookRow>(
      `SELECT * FROM payments.webhooks
       WHERE attempt_id = $1 ORDER BY sequence`,
      [attemptId],
    );
    return rows.map((row) => ({
      method: row.method,
      eventId: row.event_id,
      attemptId: row.attempt_id,
      receivedAt: row.received_at,
    }));
  }
}
