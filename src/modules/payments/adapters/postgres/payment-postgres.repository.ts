import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import {
  optional,
  optionalDate,
  toMoney,
} from '../../../../infrastructure/adapters/postgres/rows.js';
import type { Page } from '../../../../kernel/batches.js';
import type { PaymentRepository } from '../../contracts/payment-repository.interface.js';
import { ExchangeRate } from '../../domain/payment/exchange-rate.js';
import type {
  AttemptStatus,
  PaymentAttemptData,
} from '../../domain/payment/payment.model.js';
import { Payment } from '../../domain/payment/payment.js';

interface AttemptRow {
  readonly id: string;
  readonly method: string;
  readonly amount_cents: number;
  readonly amount_currency: string;
  readonly charge_cents: number;
  readonly charge_currency: string;
  readonly exchange_rate: number | null;
  readonly status: AttemptStatus;
  readonly started_at: string;
  readonly expires_at: string;
  readonly checked_at: string | null;
  readonly gateway_code: string | null;
  readonly payment_url: string | null;
  readonly reason: string | null;
  readonly refund_id: string | null;
}

interface PaymentRow {
  readonly reference: string;
  readonly customer_id: string;
  readonly amount_cents: number;
  readonly currency: string;
  readonly return_url: string;
  readonly paid_by: string | null;
  readonly applied_at: Date | null;
  readonly attempts: readonly AttemptRow[];
}

export class PaymentPostgresRepository implements PaymentRepository {
  constructor(private readonly database: PostgresDatabase) {}

  /** Los intentos van en orden: uno se cierra antes de que otro se abra. */
  async save(payment: Payment): Promise<void> {
    const data = payment.toData();
    await this.database.run(async () => {
      await this.database.query(
        `INSERT INTO payments.payments
           (reference, customer_id, amount_cents, currency, return_url, paid_by,
            applied_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (reference) DO UPDATE SET
           amount_cents = excluded.amount_cents,
           currency = excluded.currency,
           paid_by = excluded.paid_by,
           applied_at = excluded.applied_at`,
        [
          data.reference,
          data.customerId,
          data.amount.cents,
          data.amount.currency,
          data.returnUrl,
          data.paidBy,
          data.appliedAt,
        ],
      );
      await this.database.query(
        `INSERT INTO payments.attempts
           (reference, position, id, method, amount_cents, amount_currency,
            charge_cents, charge_currency, exchange_rate, status, started_at,
            expires_at, checked_at, gateway_code, payment_url, reason, refund_id)
         SELECT $1, * FROM jsonb_to_recordset($2) AS item
           (position integer, id text, method text, amount_cents bigint,
            amount_currency text, charge_cents bigint, charge_currency text,
            exchange_rate integer, status text, started_at timestamptz,
            expires_at timestamptz, checked_at timestamptz, gateway_code text,
            payment_url text, reason text, refund_id text)
         ORDER BY position
         ON CONFLICT (id) DO UPDATE SET
           status = excluded.status,
           checked_at = excluded.checked_at,
           gateway_code = excluded.gateway_code,
           payment_url = excluded.payment_url,
           reason = excluded.reason,
           refund_id = excluded.refund_id`,
        [data.reference, JSON.stringify(data.attempts.map(toRow))],
      );
    });
  }

  async findByReference(reference: string): Promise<Payment | undefined> {
    return (await this.findWhere('reference = $1', reference))[0];
  }

  async findByAttempt(attemptId: string): Promise<Payment | undefined> {
    const [payment] = await this.findWhere(
      'reference = (SELECT reference FROM payments.attempts WHERE id = $1)',
      attemptId,
    );
    return payment;
  }

  async findToVerify(now: Date, page: Page): Promise<string[]> {
    const rows = await this.database.query<{ reference: string }>(
      `SELECT reference FROM payments.attempts
       WHERE status IN ('created', 'processing', 'uncertain')
         AND (status = 'uncertain' OR expires_at <= $1)
         AND reference > $2
       ORDER BY reference LIMIT $3`,
      [now, page.after, page.limit],
    );
    return rows.map(({ reference }) => reference);
  }

  async findToApply(page: Page): Promise<string[]> {
    const rows = await this.database.query<{ reference: string }>(
      `SELECT reference FROM payments.payments
       WHERE paid_by IS NOT NULL AND applied_at IS NULL AND reference > $1
       ORDER BY reference LIMIT $2`,
      [page.after, page.limit],
    );
    return rows.map(({ reference }) => reference);
  }

  private async findWhere(
    condition: string,
    ...values: readonly string[]
  ): Promise<Payment[]> {
    const rows = await this.database.query<PaymentRow>(
      `SELECT *, (
         SELECT coalesce(json_agg(item ORDER BY position), '[]')
         FROM payments.attempts item WHERE item.reference = payments.reference
       ) AS attempts
       FROM payments.payments WHERE ${condition} ORDER BY sequence`,
      values,
    );
    return rows.map((row) =>
      Payment.restore({
        reference: row.reference,
        customerId: row.customer_id,
        amount: toMoney(row.amount_cents, row.currency),
        returnUrl: row.return_url,
        paidBy: optional(row.paid_by),
        appliedAt: optional(row.applied_at),
        attempts: row.attempts.map(toAttempt),
      }),
    );
  }
}

function toRow(attempt: PaymentAttemptData, position: number) {
  return {
    position,
    id: attempt.id,
    method: attempt.method,
    amount_cents: attempt.amount.cents,
    amount_currency: attempt.amount.currency,
    charge_cents: attempt.charge.cents,
    charge_currency: attempt.charge.currency,
    exchange_rate: attempt.exchangeRate?.value,
    status: attempt.status,
    started_at: attempt.startedAt,
    expires_at: attempt.expiresAt,
    checked_at: attempt.checkedAt,
    gateway_code: attempt.gatewayCode,
    payment_url: attempt.paymentUrl,
    reason: attempt.reason,
    refund_id: attempt.refundId,
  };
}

function toAttempt(row: AttemptRow): PaymentAttemptData {
  const amount = toMoney(row.amount_cents, row.amount_currency);
  const charge = toMoney(row.charge_cents, row.charge_currency);
  return {
    id: row.id,
    method: row.method,
    amount,
    charge,
    exchangeRate:
      row.exchange_rate === null
        ? undefined
        : ExchangeRate.of(amount.currency, charge.currency, row.exchange_rate),
    status: row.status,
    startedAt: new Date(row.started_at),
    expiresAt: new Date(row.expires_at),
    checkedAt: optionalDate(row.checked_at),
    gatewayCode: optional(row.gateway_code),
    paymentUrl: optional(row.payment_url),
    reason: optional(row.reason),
    refundId: optional(row.refund_id),
  };
}
