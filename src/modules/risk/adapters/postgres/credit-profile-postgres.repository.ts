import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import {
  optional,
  toMoney,
} from '../../../../infrastructure/adapters/postgres/rows.js';
import type { CreditProfileRepository } from '../../contracts/credit-profile-repository.interface.js';
import { CreditProfile } from '../../domain/credit-profile/credit-profile.js';
import type {
  BlockReason,
  ScoreMovementType,
} from '../../domain/credit-profile/credit-profile.model.js';

interface ProfileRow {
  readonly credit_limit_cents: number;
  readonly currency: string;
  readonly waiting_since: Date | null;
  readonly block_reason: BlockReason | null;
  readonly reservations: readonly {
    readonly purchase_id: string;
    readonly amount_cents: number;
    readonly currency: string;
  }[];
  readonly movements: readonly {
    readonly type: ScoreMovementType;
    readonly purchase_id: string;
    readonly installment: number | null;
    readonly points: number;
    readonly date: string;
  }[];
}

export class CreditProfilePostgresRepository implements CreditProfileRepository {
  constructor(private readonly database: PostgresDatabase) {}

  /** Las reservas se reemplazan; los movimientos de puntos solo se agregan. */
  async save(profile: CreditProfile): Promise<void> {
    const data = profile.toData();
    const { customerId, creditLimit } = data;
    await this.database.run(async () => {
      await this.database.query(
        `INSERT INTO risk.profiles
           (customer_id, credit_limit_cents, currency, waiting_since, block_reason)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (customer_id) DO UPDATE SET
           credit_limit_cents = excluded.credit_limit_cents,
           currency = excluded.currency,
           waiting_since = excluded.waiting_since,
           block_reason = excluded.block_reason`,
        [
          customerId,
          creditLimit.cents,
          creditLimit.currency,
          data.waitingSince,
          data.blockReason,
        ],
      );
      await this.database.query(
        'DELETE FROM risk.reservations WHERE customer_id = $1',
        [customerId],
      );
      await this.database.query(
        `INSERT INTO risk.reservations
           (customer_id, purchase_id, position, amount_cents, currency)
         SELECT $1, * FROM jsonb_to_recordset($2) AS item
           (purchase_id text, position integer, amount_cents bigint, currency text)`,
        [
          customerId,
          JSON.stringify(
            data.reservations.map(({ purchaseId, amount }, position) => ({
              purchase_id: purchaseId,
              position,
              amount_cents: amount.cents,
              currency: amount.currency,
            })),
          ),
        ],
      );
      await this.database.query(
        `INSERT INTO risk.movements
           (customer_id, position, type, purchase_id, installment, points, date)
         SELECT $1, * FROM jsonb_to_recordset($2) AS item
           (position integer, type text, purchase_id text, installment integer,
            points integer, date timestamptz)
         ON CONFLICT DO NOTHING`,
        [
          customerId,
          JSON.stringify(
            data.movements.map(({ purchaseId, ...movement }, position) => ({
              ...movement,
              purchase_id: purchaseId,
              position,
            })),
          ),
        ],
      );
    });
  }

  async findByCustomer(customerId: string): Promise<CreditProfile | undefined> {
    const [row] = await this.database.query<ProfileRow>(
      `SELECT *,
         (SELECT coalesce(json_agg(item ORDER BY position), '[]')
          FROM risk.reservations item
          WHERE item.customer_id = profiles.customer_id) AS reservations,
         (SELECT coalesce(json_agg(item ORDER BY position), '[]')
          FROM risk.movements item
          WHERE item.customer_id = profiles.customer_id) AS movements
       FROM risk.profiles WHERE customer_id = $1`,
      [customerId],
    );
    return (
      row &&
      CreditProfile.restore({
        customerId,
        creditLimit: toMoney(row.credit_limit_cents, row.currency),
        waitingSince: optional(row.waiting_since),
        blockReason: optional(row.block_reason),
        reservations: row.reservations.map((item) => ({
          purchaseId: item.purchase_id,
          amount: toMoney(item.amount_cents, item.currency),
        })),
        movements: row.movements.map((item) => ({
          type: item.type,
          purchaseId: item.purchase_id,
          installment: optional(item.installment),
          points: item.points,
          date: new Date(item.date),
        })),
      })
    );
  }
}
