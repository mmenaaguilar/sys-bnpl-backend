import { Money } from '../../../../kernel/money/money.js';
import { InstallmentNotPayableError } from './credit.errors.js';
import type { InstallmentData, ReminderKind } from './credit.model.js';

/** Una cuota. Solo la modifica `Credit`. */
export class Installment {
  private constructor(private data: InstallmentData) {}

  static create(number: number, amount: Money, dueAt: Date): Installment {
    return new Installment({
      number,
      amount,
      dueAt,
      lateFee: Money.zero(amount.currency),
      status: 'pending',
      reminders: [],
    });
  }

  static restore(data: InstallmentData): Installment {
    return new Installment(data);
  }

  toData(): InstallmentData {
    return this.data;
  }

  isUnpaid(): boolean {
    return this.data.status === 'pending' || this.data.status === 'overdue';
  }

  amountDue(): Money {
    const { amount, lateFee } = this.data;
    return this.isUnpaid() ? amount.add(lateFee) : Money.zero(amount.currency);
  }

  /** La mora cobrada es la que vio el cliente, aunque después haya subido. */
  pay(paid: Money, date: Date): void {
    const { amount } = this.data;
    if (
      !this.isUnpaid() ||
      amount.isGreaterThan(paid) ||
      paid.isGreaterThan(this.amountDue())
    ) {
      throw new InstallmentNotPayableError(
        'El pago no corresponde a lo que se debe de la cuota.',
      );
    }
    this.data = {
      ...this.data,
      status: 'paid',
      lateFee: paid.subtract(amount),
      paidAt: date,
    };
  }

  /** Indica si acaba de vencer. */
  markOverdue(now: Date): boolean {
    if (this.data.status !== 'pending' || now <= this.data.dueAt) return false;
    this.data = { ...this.data, status: 'overdue' };
    return true;
  }

  addLateFee(fee: Money): void {
    this.data = { ...this.data, lateFee: this.data.lateFee.add(fee) };
  }

  cancel(): void {
    if (this.isUnpaid()) this.data = { ...this.data, status: 'cancelled' };
  }

  /** Anota un recordatorio. Devuelve `false` si ya se había enviado. */
  addReminder(kind: ReminderKind): boolean {
    if (this.data.reminders.includes(kind)) return false;
    this.data = { ...this.data, reminders: [...this.data.reminders, kind] };
    return true;
  }
}
