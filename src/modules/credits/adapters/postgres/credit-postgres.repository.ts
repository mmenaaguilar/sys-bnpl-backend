import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import {
  optional,
  optionalDate,
  toMoney,
} from '../../../../infrastructure/adapters/postgres/rows.js';
import type { Page } from '../../../../kernel/batches.js';
import type {
  ActiveCreditTotals,
  CreditFilter,
  CreditPage,
  CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import type {
  CreditStatus,
  InstallmentStatus,
  ReminderKind,
} from '../../domain/credit/credit.model.js';
import { Credit } from '../../domain/credit/credit.js';
import { endOfDayAfter } from '../../domain/credit/peru-calendar.js';

interface CreditRow {
  readonly id: string;
  readonly customer_id: string;
  readonly merchant_id: string;
  readonly merchant_name: string;
  readonly order_id: string;
  readonly description: string;
  readonly total_cents: number;
  readonly currency: string;
  readonly installment_due_days: number[];
  readonly late_fee_cents: number;
  readonly max_late_fee_cents: number;
  readonly write_off_after_days: number;
  readonly status: CreditStatus;
  readonly created_at: Date;
  readonly closed_at: Date | null;
  readonly installments: readonly {
    readonly number: number;
    readonly amount_cents: number;
    readonly late_fee_cents: number;
    readonly due_at: string;
    readonly status: InstallmentStatus;
    readonly paid_at: string | null;
    readonly reminders: readonly ReminderKind[];
  }[];
}

const SELECT_CREDITS = `SELECT *, (
    SELECT json_agg(item ORDER BY number) FROM credits.installments item
    WHERE item.credit_id = credits.id
  ) AS installments
  FROM credits.credits`;

export class CreditPostgresRepository implements CreditRepository {
  constructor(private readonly database: PostgresDatabase) {}

  /** De un crédito guardado solo cambian su estado y sus cuotas. */
  async save(credit: Credit): Promise<void> {
    const data = credit.toData();
    const { total, terms } = data;
    await this.database.run(async () => {
      await this.database.query(
        `INSERT INTO credits.credits
           (id, customer_id, merchant_id, merchant_name, order_id, description,
            total_cents, currency, installment_due_days, late_fee_cents,
            max_late_fee_cents, write_off_after_days, status, created_at, closed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           status = excluded.status,
           closed_at = excluded.closed_at`,
        [
          data.id,
          data.customerId,
          data.merchantId,
          data.merchantName,
          data.orderId,
          data.description,
          total.cents,
          total.currency,
          terms.installmentDueDays,
          terms.lateFeePerInstallment.cents,
          terms.maxLateFeePerCredit.cents,
          terms.writeOffAfterDays,
          data.status,
          data.createdAt,
          data.closedAt,
        ],
      );
      await this.database.query(
        `INSERT INTO credits.installments
           (credit_id, number, amount_cents, late_fee_cents, due_at, status,
            paid_at, reminders)
         SELECT $1, * FROM jsonb_to_recordset($2) AS item
           (number integer, amount_cents bigint, late_fee_cents bigint,
            due_at timestamptz, status text, paid_at timestamptz, reminders text[])
         ON CONFLICT (credit_id, number) DO UPDATE SET
           late_fee_cents = excluded.late_fee_cents,
           status = excluded.status,
           paid_at = excluded.paid_at,
           reminders = excluded.reminders`,
        [
          data.id,
          JSON.stringify(
            data.installments.map((installment) => ({
              number: installment.number,
              amount_cents: installment.amount.cents,
              late_fee_cents: installment.lateFee.cents,
              due_at: installment.dueAt,
              status: installment.status,
              paid_at: installment.paidAt,
              reminders: installment.reminders,
            })),
          ),
        ],
      );
    });
  }

  async findById(id: string): Promise<Credit | undefined> {
    return (await this.findWhere('id = $1', id))[0];
  }

  async findByOrder(orderId: string): Promise<Credit | undefined> {
    return (await this.findWhere('order_id = $1', orderId))[0];
  }

  findByCustomer(customerId: string): Promise<Credit[]> {
    return this.findWhere('customer_id = $1', customerId);
  }

  async findPage(
    customerId: string,
    { offset, limit, orderId, ids }: CreditFilter,
  ): Promise<CreditPage> {
    const matches = `customer_id = $1
      AND ($2::text IS NULL OR order_id = $2)
      AND ($3::text[] IS NULL OR id = ANY ($3))`;
    const values = [customerId, orderId ?? null, ids ?? null];
    const rows = await this.database.query<CreditRow>(
      `${SELECT_CREDITS} WHERE ${matches}
       ORDER BY sequence DESC LIMIT $4 OFFSET $5`,
      [...values, limit, offset],
    );
    const [count] = await this.database.query<{ total: number }>(
      `SELECT count(*)::bigint AS total FROM credits.credits WHERE ${matches}`,
      values,
    );
    return { credits: rows.map(toCredit), total: count?.total ?? 0 };
  }

  async sumActive(): Promise<ActiveCreditTotals> {
    const [row] = await this.database.query<Record<string, number>>(
      `SELECT
         count(DISTINCT credit.id) AS active,
         count(DISTINCT credit.id) FILTER (WHERE credit.status = 'overdue')
           AS overdue,
         coalesce(sum(item.amount_cents + item.late_fee_cents), 0)::bigint
           AS outstanding_cents,
         coalesce(sum(item.amount_cents + item.late_fee_cents)
           FILTER (WHERE item.status = 'overdue'), 0)::bigint AS overdue_cents
       FROM credits.credits credit
       JOIN credits.installments item ON item.credit_id = credit.id
         AND item.status IN ('pending', 'overdue')
       WHERE credit.status IN ('active', 'overdue') AND credit.currency = 'PEN'`,
    );
    return {
      activeCredits: row?.active ?? 0,
      overdueCredits: row?.overdue ?? 0,
      outstanding: toMoney(row?.outstanding_cents ?? 0, 'PEN'),
      overdue: toMoney(row?.overdue_cents ?? 0, 'PEN'),
    };
  }

  findNotStarted(createdUntil: Date, page: Page): Promise<string[]> {
    return this.findIds(
      `SELECT id FROM credits.credits
       WHERE status = 'pending' AND created_at <= $3`,
      page,
      createdUntil,
    );
  }

  findNewlyOverdue(now: Date, page: Page): Promise<string[]> {
    return this.findIds(
      `SELECT DISTINCT credit.id
       FROM credits.installments item
       JOIN credits.credits credit ON credit.id = item.credit_id
       WHERE item.status IN ('pending', 'overdue') AND item.due_at < $3
         AND credit.status IN ('active', 'overdue')
         AND (item.status = 'pending' OR item.due_at
              + credit.write_off_after_days * interval '24 hours' <= $4)`,
      page,
      now,
      endOfDayAfter(now, 0),
    );
  }

  findToRemind(now: Date, daysBefore: number, page: Page): Promise<string[]> {
    return this.findIds(
      `SELECT DISTINCT credit.id
       FROM credits.installments item
       JOIN credits.credits credit ON credit.id = item.credit_id
       WHERE item.status IN ('pending', 'overdue') AND item.due_at <= $5
         AND credit.status IN ('active', 'overdue')
         AND CASE WHEN item.due_at <= $3 THEN 'overdue'
                  WHEN item.due_at <= $4 THEN 'due-today'
                  ELSE 'upcoming' END <> ALL (item.reminders)`,
      page,
      endOfDayAfter(now, -1),
      endOfDayAfter(now, 0),
      endOfDayAfter(now, daysBefore),
    );
  }

  /** En `source`, los dos primeros valores son los de la página. */
  private async findIds(
    source: string,
    { after, limit }: Page,
    ...values: readonly Date[]
  ): Promise<string[]> {
    const rows = await this.database.query<{ id: string }>(
      `SELECT id FROM (${source}) AS found
       WHERE id > $1 ORDER BY id LIMIT $2`,
      [after, limit, ...values],
    );
    return rows.map(({ id }) => id);
  }

  private async findWhere(
    condition: string,
    ...values: readonly unknown[]
  ): Promise<Credit[]> {
    const rows = await this.database.query<CreditRow>(
      `${SELECT_CREDITS} WHERE ${condition} ORDER BY sequence`,
      values,
    );
    return rows.map(toCredit);
  }
}

function toCredit(row: CreditRow): Credit {
  const money = (cents: number) => toMoney(cents, row.currency);
  return Credit.restore({
    id: row.id,
    customerId: row.customer_id,
    merchantId: row.merchant_id,
    merchantName: row.merchant_name,
    orderId: row.order_id,
    description: row.description,
    total: money(row.total_cents),
    terms: {
      installmentDueDays: row.installment_due_days,
      lateFeePerInstallment: money(row.late_fee_cents),
      maxLateFeePerCredit: money(row.max_late_fee_cents),
      writeOffAfterDays: row.write_off_after_days,
    },
    status: row.status,
    createdAt: row.created_at,
    closedAt: optional(row.closed_at),
    installments: row.installments.map((item) => ({
      number: item.number,
      amount: money(item.amount_cents),
      lateFee: money(item.late_fee_cents),
      dueAt: new Date(item.due_at),
      status: item.status,
      paidAt: optionalDate(item.paid_at),
      reminders: item.reminders,
    })),
  });
}
