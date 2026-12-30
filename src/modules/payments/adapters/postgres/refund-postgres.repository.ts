import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import {
  optional,
  toMoney,
} from '../../../../infrastructure/adapters/postgres/rows.js';
import type { RefundRepository } from '../../contracts/refund-repository.interface.js';
import type {
  RefundKind,
  RefundStatus,
} from '../../domain/refund/refund.model.js';
import { Refund } from '../../domain/refund/refund.js';

interface RefundRow {
  readonly id: string;
  readonly reference: string;
  readonly attempt_id: string;
  readonly method: string;
  readonly charge_code: string;
  readonly charge_cents: number;
  readonly charge_currency: string;
  readonly amount_cents: number;
  readonly amount_currency: string;
  readonly kind: RefundKind;
  readonly reason: string;
  readonly requested_at: Date;
  readonly status: RefundStatus;
  readonly failures: number;
  readonly refund_code: string | null;
  readonly failure_reason: string | null;
}

export class RefundPostgresRepository implements RefundRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async save(refund: Refund): Promise<void> {
    const data = refund.toData();
    await this.database.query(
      `INSERT INTO payments.refunds
         (id, reference, attempt_id, method, charge_code, charge_cents,
          charge_currency, amount_cents, amount_currency, kind, reason,
          requested_at, status, failures, refund_code, failure_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT (id) DO UPDATE SET
         status = excluded.status,
         failures = excluded.failures,
         refund_code = excluded.refund_code,
         failure_reason = excluded.failure_reason`,
      [
        data.id,
        data.reference,
        data.attemptId,
        data.method,
        data.chargeCode,
        data.charge.cents,
        data.charge.currency,
        data.amount.cents,
        data.amount.currency,
        data.kind,
        data.reason,
        data.requestedAt,
        data.status,
        data.failures,
        data.refundCode,
        data.failureReason,
      ],
    );
  }

  async findById(id: string): Promise<Refund | undefined> {
    return (await this.findWhere('id = $1', id))[0];
  }

  findByReference(reference: string): Promise<Refund[]> {
    return this.findWhere('reference = $1', reference);
  }

  findUnfinished(): Promise<Refund[]> {
    return this.findWhere(`status <> 'completed'`);
  }

  private async findWhere(
    condition: string,
    ...values: readonly string[]
  ): Promise<Refund[]> {
    const rows = await this.database.query<RefundRow>(
      `SELECT * FROM payments.refunds WHERE ${condition} ORDER BY sequence`,
      values,
    );
    return rows.map((row) =>
      Refund.restore({
        id: row.id,
        reference: row.reference,
        attemptId: row.attempt_id,
        method: row.method,
        chargeCode: row.charge_code,
        charge: toMoney(row.charge_cents, row.charge_currency),
        amount: toMoney(row.amount_cents, row.amount_currency),
        kind: row.kind,
        reason: row.reason,
        requestedAt: row.requested_at,
        status: row.status,
        failures: row.failures,
        refundCode: optional(row.refund_code),
        failureReason: optional(row.failure_reason),
      }),
    );
  }
}
