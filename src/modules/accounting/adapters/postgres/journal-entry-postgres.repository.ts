import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import { toMoney } from '../../../../infrastructure/adapters/postgres/rows.js';
import type { JournalEntryRepository } from '../../contracts/journal-entry-repository.interface.js';
import type {
  Account,
  EntrySide,
} from '../../domain/journal-entry/journal-entry.model.js';
import { JournalEntry } from '../../domain/journal-entry/journal-entry.js';

interface EntryRow {
  readonly id: string;
  readonly date: Date;
  readonly concept: string;
  readonly reference: string;
  readonly lines: readonly {
    readonly account: Account;
    readonly side: EntrySide;
    readonly amount_cents: number;
    readonly currency: string;
  }[];
}

export class JournalEntryPostgresRepository implements JournalEntryRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async add(entry: JournalEntry): Promise<void> {
    await this.database.run(async () => {
      await this.database.query(
        `INSERT INTO accounting.entries (id, date, concept, reference)
         VALUES ($1, $2, $3, $4)`,
        [entry.id, entry.date, entry.concept, entry.reference],
      );
      await this.database.query(
        `INSERT INTO accounting.lines
           (entry_id, position, account, side, amount_cents, currency)
         SELECT $1, * FROM jsonb_to_recordset($2) AS item
           (position integer, account text, side text, amount_cents bigint,
            currency text)`,
        [
          entry.id,
          JSON.stringify(
            entry.lines.map(({ account, side, amount }, position) => ({
              position,
              account,
              side,
              amount_cents: amount.cents,
              currency: amount.currency,
            })),
          ),
        ],
      );
    });
  }

  async findByReference(reference: string): Promise<JournalEntry | undefined> {
    return (await this.findWhere('reference = $1', reference))[0];
  }

  findAll(): Promise<JournalEntry[]> {
    return this.findWhere('true');
  }

  private async findWhere(
    condition: string,
    ...values: readonly string[]
  ): Promise<JournalEntry[]> {
    const rows = await this.database.query<EntryRow>(
      `SELECT *, (
         SELECT json_agg(item ORDER BY position) FROM accounting.lines item
         WHERE item.entry_id = entries.id
       ) AS lines
       FROM accounting.entries WHERE ${condition} ORDER BY sequence`,
      values,
    );
    return rows.map(({ id, date, concept, reference, lines }) =>
      JournalEntry.restore({
        id,
        date,
        concept,
        reference,
        lines: lines.map(({ account, side, amount_cents, currency }) => ({
          account,
          side,
          amount: toMoney(amount_cents, currency),
        })),
      }),
    );
  }
}
