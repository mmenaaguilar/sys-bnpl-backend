import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import { optional } from '../../../../infrastructure/adapters/postgres/rows.js';
import type { Page } from '../../../../kernel/batches.js';
import type { NoticeRepository } from '../../contracts/notice-repository.interface.js';
import type { NoticeType } from '../../domain/notice/notice.model.js';
import { Notice } from '../../domain/notice/notice.js';

interface NoticeRow {
  readonly id: string;
  readonly merchant_id: string;
  readonly order_id: string;
  readonly merchant_order_id: string;
  readonly type: NoticeType;
  readonly created_at: Date;
  readonly failures: number;
  readonly next_attempt_at: Date;
  readonly delivered_at: Date | null;
}

export class NoticePostgresRepository implements NoticeRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async save(notice: Notice): Promise<void> {
    const data = notice.toData();
    await this.database.query(
      `INSERT INTO merchants.notices
         (id, merchant_id, order_id, merchant_order_id, type, created_at,
          failures, next_attempt_at, delivered_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         failures = excluded.failures,
         next_attempt_at = excluded.next_attempt_at,
         delivered_at = excluded.delivered_at`,
      [
        data.id,
        data.merchantId,
        data.orderId,
        data.merchantOrderId,
        data.type,
        data.createdAt,
        data.failures,
        data.nextAttemptAt,
        data.deliveredAt,
      ],
    );
  }

  async findDue(now: Date, maxFailures: number, page: Page): Promise<string[]> {
    const rows = await this.database.query<{ id: string }>(
      `SELECT id FROM merchants.notices
       WHERE delivered_at IS NULL AND next_attempt_at <= $1 AND failures < $2
         AND id > $3
       ORDER BY id LIMIT $4`,
      [now, maxFailures, page.after, page.limit],
    );
    return rows.map(({ id }) => id);
  }

  async findById(id: string): Promise<Notice | undefined> {
    return (await this.findWhere('id = $1', id))[0];
  }

  findByOrders(orderIds: readonly string[]): Promise<Notice[]> {
    return this.findWhere('order_id = ANY ($1)', orderIds);
  }

  private async findWhere(condition: string, value: unknown) {
    const rows = await this.database.query<NoticeRow>(
      `SELECT * FROM merchants.notices WHERE ${condition} ORDER BY sequence`,
      [value],
    );
    return rows.map((row) =>
      Notice.restore({
        id: row.id,
        merchantId: row.merchant_id,
        orderId: row.order_id,
        merchantOrderId: row.merchant_order_id,
        type: row.type,
        createdAt: row.created_at,
        failures: row.failures,
        nextAttemptAt: row.next_attempt_at,
        deliveredAt: optional(row.delivered_at),
      }),
    );
  }
}
