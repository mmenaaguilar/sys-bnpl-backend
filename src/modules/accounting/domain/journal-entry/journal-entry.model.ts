import type { Money } from '../../../../kernel/money/money.js';

export type Account =
  /** Dinero disponible: entra por las pasarelas y sale a comercios o clientes. */
  | 'cash'
  /** Cuotas que los clientes aún deben. */
  | 'installments-receivable'
  /** Ventas confirmadas que aún se deben a los comercios. */
  | 'merchants-payable'
  /** Cobros que hay que devolver a los clientes. */
  | 'refunds-payable'
  | 'commission-income'
  | 'late-fee-income'
  | 'credit-losses';

/** Debe (`debit`) o haber (`credit`). */
export type EntrySide = 'debit' | 'credit';

export interface JournalLine {
  readonly account: Account;
  readonly side: EntrySide;
  readonly amount: Money;
}

export interface JournalEntryData {
  readonly id: string;
  readonly date: Date;
  readonly concept: string;
  /** Identifica la operación que origina el asiento; no se repite. */
  readonly reference: string;
  readonly lines: readonly JournalLine[];
}
