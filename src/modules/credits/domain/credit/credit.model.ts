import type { Money } from '../../../../kernel/money/money.js';

export type CreditStatus =
  /** Falta pagar la primera cuota. */
  | 'pending'
  | 'active'
  | 'overdue'
  | 'paid'
  | 'written-off'
  | 'returned'
  | 'cancelled';

export type InstallmentStatus = 'pending' | 'overdue' | 'paid' | 'cancelled';

export type ReminderKind = 'upcoming' | 'due-today' | 'overdue';

/** Copia de las reglas vigentes al comprar. */
export interface CreditTerms {
  readonly installmentDueDays: readonly number[];
  readonly lateFeePerInstallment: Money;
  readonly maxLateFeePerCredit: Money;
  readonly writeOffAfterDays: number;
}

export interface InstallmentData {
  readonly number: number;
  readonly amount: Money;
  readonly lateFee: Money;
  readonly dueAt: Date;
  readonly status: InstallmentStatus;
  readonly paidAt?: Date;
  /** Recordatorios ya enviados. */
  readonly reminders: readonly ReminderKind[];
}

export interface NewCredit {
  readonly id: string;
  readonly customerId: string;
  readonly merchantId: string;
  readonly merchantName: string;
  readonly orderId: string;
  readonly description: string;
  readonly total: Money;
  readonly terms: CreditTerms;
  readonly createdAt: Date;
}

export interface CreditData extends NewCredit {
  readonly status: CreditStatus;
  readonly installments: readonly InstallmentData[];
  /** Cuándo se anuló o se devolvió. */
  readonly closedAt?: Date;
}

export interface InstallmentPayment {
  readonly principal: Money;
  readonly lateFee: Money;
  /** Era la primera cuota: el crédito acaba de activarse. */
  readonly activated: boolean;
  /** El crédito se había dado por perdido. */
  readonly recovered: boolean;
}

export interface PurchaseReturn {
  /** Cuotas pagadas que hay que reembolsar. */
  readonly paidInstallments: readonly number[];
  readonly paidPrincipal: Money;
  readonly paidLateFees: Money;
  /** Cupo que la compra aún ocupaba. */
  readonly unpaidPrincipal: Money;
}

export interface Reminder {
  readonly installment: number;
  readonly kind: ReminderKind;
  readonly amount: Money;
  readonly dueAt: Date;
}
