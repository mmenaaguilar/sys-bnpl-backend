import type { Money } from '../../../../kernel/money/money.js';
import {
  InvalidJournalEntryError,
  UnbalancedJournalEntryError,
} from './journal-entry.errors.js';
import type {
  EntrySide,
  JournalEntryData,
  JournalLine,
} from './journal-entry.model.js';

const REVERSAL_PREFIX = 'reversal:';

/** Asiento contable. No se edita ni se borra: un error se corrige con `reverse`. */
export class JournalEntry {
  readonly id: string;
  readonly concept: string;
  readonly reference: string;
  readonly lines: readonly JournalLine[];
  private readonly timestamp: number;

  private constructor(data: JournalEntryData) {
    this.id = data.id;
    this.concept = data.concept;
    this.reference = data.reference;
    this.lines = Object.freeze(
      data.lines.map(({ account, side, amount }) =>
        Object.freeze({ account, side, amount }),
      ),
    );
    this.timestamp = data.date.getTime();
    Object.freeze(this);
  }

  static record(data: JournalEntryData): JournalEntry {
    if (!data.concept.trim() || !data.reference.trim()) {
      throw new InvalidJournalEntryError(
        'El asiento necesita un concepto y una referencia.',
      );
    }
    if (data.reference.startsWith(REVERSAL_PREFIX)) {
      throw new InvalidJournalEntryError(
        `El prefijo ${REVERSAL_PREFIX} está reservado para las anulaciones.`,
      );
    }
    if (data.lines.some(({ amount }) => amount.isZero())) {
      throw new InvalidJournalEntryError(
        'Cada movimiento debe tener un monto mayor que cero.',
      );
    }
    const debit = total(data.lines, 'debit');
    const credit = total(data.lines, 'credit');
    if (!debit || !credit) {
      throw new InvalidJournalEntryError(
        'El asiento necesita al menos un movimiento en el debe y otro en el haber.',
      );
    }
    if (!debit.equals(credit)) throw new UnbalancedJournalEntryError();

    return new JournalEntry(data);
  }

  /** Recupera un asiento guardado. */
  static restore(data: JournalEntryData): JournalEntry {
    return new JournalEntry(data);
  }

  get date(): Date {
    return new Date(this.timestamp);
  }

  /** Crea el asiento contrario; este no cambia. */
  reverse(id: string, date: Date): JournalEntry {
    if (this.reference.startsWith(REVERSAL_PREFIX)) {
      throw new InvalidJournalEntryError('Una anulación no se puede anular.');
    }
    return new JournalEntry({
      id,
      date,
      concept: `Anulación: ${this.concept}`,
      reference: `${REVERSAL_PREFIX}${this.reference}`,
      lines: this.lines.map(({ account, side, amount }) => ({
        account,
        side: side === 'debit' ? 'credit' : 'debit',
        amount,
      })),
    });
  }

  hasSameLines(lines: readonly JournalLine[]): boolean {
    return (
      lines.length === this.lines.length &&
      this.lines.every((line, index) => {
        const other = lines[index];
        return (
          other !== undefined &&
          line.account === other.account &&
          line.side === other.side &&
          line.amount.equals(other.amount)
        );
      })
    );
  }
}

function total(
  lines: readonly JournalLine[],
  side: EntrySide,
): Money | undefined {
  return lines
    .filter((line) => line.side === side)
    .reduce<Money | undefined>(
      (sum, { amount }) => sum?.add(amount) ?? amount,
      undefined,
    );
}
