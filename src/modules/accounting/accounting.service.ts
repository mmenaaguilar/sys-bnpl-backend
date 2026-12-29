import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import { Money } from '../../kernel/money/money.js';
import {
  JOURNAL_ENTRY_REPOSITORY,
  type JournalEntryRepository,
} from './contracts/journal-entry-repository.interface.js';
import {
  JournalEntryNotFoundError,
  ReferenceAlreadyUsedError,
} from './domain/journal-entry/journal-entry.errors.js';
import { JournalEntry } from './domain/journal-entry/journal-entry.js';
import type {
  Account,
  JournalEntryData,
} from './domain/journal-entry/journal-entry.model.js';

export type RecordEntryInput = Omit<JournalEntryData, 'id' | 'date'>;

/** Totales de una cuenta en una moneda. */
export interface AccountBalance {
  readonly account: Account;
  readonly debit: Money;
  readonly credit: Money;
}

/** Sus cambios se unen a la unidad de trabajo de quien lo llama. */
@Injectable()
export class AccountingService {
  constructor(
    @Inject(JOURNAL_ENTRY_REPOSITORY)
    private readonly entries: JournalEntryRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Repetir la misma operación no crea otro asiento. */
  async record(input: RecordEntryInput): Promise<void> {
    const entry = JournalEntry.record({
      ...input,
      id: randomUUID(),
      date: this.clock.now(),
    });
    await this.unitOfWork.run(async () => {
      const existing = await this.entries.findByReference(entry.reference);
      if (!existing) return this.entries.add(entry);
      if (!existing.hasSameLines(entry.lines)) {
        throw new ReferenceAlreadyUsedError(entry.reference);
      }
    });
  }

  /** Anula un asiento con otro contrario. Repetirlo no cambia nada. */
  async reverse(reference: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const entry = await this.entries.findByReference(reference);
      if (!entry) throw new JournalEntryNotFoundError(reference);

      const reversal = entry.reverse(randomUUID(), this.clock.now());
      if (await this.entries.findByReference(reversal.reference)) return;
      await this.entries.add(reversal);
    });
  }

  /** Solo incluye las cuentas con movimientos. */
  async getBalances(): Promise<AccountBalance[]> {
    const balances = new Map<string, AccountBalance>();
    for (const { lines } of await this.entries.findAll()) {
      for (const { account, side, amount } of lines) {
        const key = `${account}:${amount.currency}`;
        const zero = Money.zero(amount.currency);
        const balance = balances.get(key) ?? {
          account,
          debit: zero,
          credit: zero,
        };
        balances.set(key, { ...balance, [side]: balance[side].add(amount) });
      }
    }
    return [...balances.values()];
  }
}
