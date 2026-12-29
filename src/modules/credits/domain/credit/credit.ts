import { Money } from '../../../../kernel/money/money.js';
import {
  InstallmentNotPayableError,
  InvalidCreditError,
  InvalidCreditStateError,
} from './credit.errors.js';
import type {
  CreditData,
  CreditStatus,
  InstallmentData,
  InstallmentPayment,
  NewCredit,
  PurchaseReturn,
  Reminder,
  ReminderKind,
} from './credit.model.js';
import { Installment } from './installment.js';
import { dayNumber, endOfDayAfter } from './peru-calendar.js';

const REFERENCE = /^installment:(.+):(\d+)$/;

/** Referencia con la que se cobra una cuota en `payments`. */
export const installmentReference = (creditId: string, number: number) =>
  `installment:${creditId}:${number}`;

/** Devuelve `undefined` si la referencia no es de una cuota. */
export function parseInstallmentReference(
  reference: string,
): { readonly creditId: string; readonly number: number } | undefined {
  const [, creditId, number] = REFERENCE.exec(reference) ?? [];
  return creditId ? { creditId, number: Number(number) } : undefined;
}

/** Compra en cuotas de un cliente. */
export class Credit {
  private readonly installmentList: readonly Installment[];
  private currentStatus: CreditStatus;
  private closedAt: Date | undefined;

  private constructor(
    private readonly details: NewCredit,
    installments: readonly Installment[],
    status: CreditStatus,
    closedAt?: Date,
  ) {
    this.installmentList = installments;
    this.currentStatus = status;
    this.closedAt = closedAt;
  }

  /** Genera las cuotas; la última absorbe los céntimos sobrantes. */
  static create(details: NewCredit): Credit {
    const { total, terms, createdAt } = details;
    const amounts = total.split(terms.installmentDueDays.length);
    if (amounts.some((amount) => amount.isZero())) {
      throw new InvalidCreditError(
        'El monto es demasiado pequeño para dividirlo en cuotas.',
      );
    }
    const installments = amounts.map((amount, index) =>
      Installment.create(
        index + 1,
        amount,
        endOfDayAfter(createdAt, terms.installmentDueDays[index] ?? 0),
      ),
    );
    return new Credit(details, installments, 'pending');
  }

  /** Recupera un crédito guardado. */
  static restore(data: CreditData): Credit {
    const { installments, status, closedAt, ...details } = data;
    return new Credit(
      details,
      installments.map((installment) => Installment.restore(installment)),
      status,
      closedAt,
    );
  }

  get id(): string {
    return this.details.id;
  }

  get customerId(): string {
    return this.details.customerId;
  }

  get merchantId(): string {
    return this.details.merchantId;
  }

  get orderId(): string {
    return this.details.orderId;
  }

  get total(): Money {
    return this.details.total;
  }

  get status(): CreditStatus {
    return this.currentStatus;
  }

  get installments(): readonly InstallmentData[] {
    return this.installmentList.map((installment) => installment.toData());
  }

  get createdAt(): Date {
    return this.details.createdAt;
  }

  /** La única cuota que puede tener un pago en curso. */
  get nextUnpaidNumber(): number | undefined {
    return this.installmentList.find((item) => item.isUnpaid())?.toData()
      .number;
  }

  /** Cuotas que no se han pagado, aunque se hayan anulado. */
  get unpaidNumbers(): readonly number[] {
    return this.installments
      .filter(({ status }) => status !== 'paid')
      .map(({ number }) => number);
  }

  get overdueNumbers(): readonly number[] {
    return this.installments
      .filter(({ status }) => status === 'overdue')
      .map(({ number }) => number);
  }

  toData(): CreditData {
    return {
      ...this.details,
      status: this.currentStatus,
      installments: this.installments,
      closedAt: this.closedAt,
    };
  }

  /** Cuota más mora. Las cuotas se pagan en orden. */
  installmentAmount(number: number): Money {
    if (this.isClosed()) {
      throw new InstallmentNotPayableError('Este crédito ya no se cobra.');
    }
    const next = this.installmentList.find((item) => item.isUnpaid());
    if (!next || next.toData().number !== number) {
      throw new InstallmentNotPayableError(
        next
          ? `La siguiente cuota por pagar es la ${next.toData().number}.`
          : 'No quedan cuotas por pagar.',
      );
    }
    return next.amountDue();
  }

  isInstallmentPaid(number: number): boolean {
    return this.find(number).toData().status === 'paid';
  }

  /** Anulado o devuelto: un cobro que llegue después se reembolsa. */
  isClosed(): boolean {
    return (
      this.currentStatus === 'cancelled' || this.currentStatus === 'returned'
    );
  }

  /** Sin cuotas vencidas ni pérdidas. */
  isUpToDate(): boolean {
    return (
      this.currentStatus !== 'overdue' && this.currentStatus !== 'written-off'
    );
  }

  /** Terminó de pagarse y ninguna cuota tuvo mora. */
  isPaidWithoutLateFees(): boolean {
    return (
      this.currentStatus === 'paid' &&
      this.sum(({ lateFee }) => lateFee).isZero()
    );
  }

  payInstallment(number: number, paid: Money, date: Date): InstallmentPayment {
    if (this.isClosed()) throw new InvalidCreditStateError();
    const activated = this.currentStatus === 'pending';
    const recovered = this.currentStatus === 'written-off';
    if (activated && number !== 1) throw new InvalidCreditStateError();

    const installment = this.find(number);
    installment.pay(paid, date);

    if (this.installments.every(({ status }) => status === 'paid')) {
      this.currentStatus = 'paid';
    } else if (!recovered) {
      this.currentStatus = this.installments.some(
        ({ status }) => status === 'overdue',
      )
        ? 'overdue'
        : 'active';
    }
    const { amount, lateFee } = installment.toData();
    return { principal: amount, lateFee, activated, recovered };
  }

  /** Vence cuotas y agrega la mora sin superar el tope. Indica si hubo cambios. */
  updateOverdue(now: Date): boolean {
    if (this.currentStatus !== 'active' && this.currentStatus !== 'overdue') {
      return false;
    }
    const expired = this.installmentList.filter((item) =>
      item.markOverdue(now),
    );
    const { lateFeePerInstallment, maxLateFeePerCredit } = this.details.terms;
    for (const installment of expired) {
      const available = maxLateFeePerCredit.subtract(
        this.sum(({ lateFee }) => lateFee),
      );
      installment.addLateFee(
        lateFeePerInstallment.isGreaterThan(available)
          ? available
          : lateFeePerInstallment,
      );
    }
    if (expired.length > 0) this.currentStatus = 'overdue';
    return expired.length > 0;
  }

  /** Lo da por perdido si pasó el plazo, y devuelve cuánto se perdió. */
  writeOff(now: Date): Money | undefined {
    const oldest = this.installments.find(({ status }) => status === 'overdue');
    if (
      this.currentStatus !== 'overdue' ||
      !oldest ||
      dayNumber(now) - dayNumber(oldest.dueAt) <
        this.details.terms.writeOffAfterDays
    ) {
      return undefined;
    }
    this.currentStatus = 'written-off';
    return this.unpaidPrincipal();
  }

  /** Anula lo pendiente e indica qué se debe reembolsar. */
  returnPurchase(now: Date): PurchaseReturn {
    if (!['active', 'overdue', 'paid'].includes(this.currentStatus)) {
      throw new InvalidCreditStateError();
    }
    const paid = this.installments.filter(({ status }) => status === 'paid');
    const { currency } = this.total;
    const result = {
      paidInstallments: paid.map(({ number }) => number),
      paidPrincipal: Money.sum(
        paid.map(({ amount }) => amount),
        currency,
      ),
      paidLateFees: Money.sum(
        paid.map(({ lateFee }) => lateFee),
        currency,
      ),
      unpaidPrincipal: this.unpaidPrincipal(),
    };
    this.close('returned', now);
    return result;
  }

  /** Solo si nunca se activó. */
  cancel(now: Date): void {
    if (this.currentStatus !== 'pending') throw new InvalidCreditStateError();
    this.close('cancelled', now);
  }

  outstandingBalance(): Money {
    return Money.sum(
      this.installmentList.map((installment) => installment.amountDue()),
      this.total.currency,
    );
  }

  /** Lo vencido que falta pagar, con su mora. */
  overdueBalance(): Money {
    return Money.sum(
      this.installmentList
        .filter((installment) => installment.toData().status === 'overdue')
        .map((installment) => installment.amountDue()),
      this.total.currency,
    );
  }

  /** Recordatorios que tocan hoy. Los anota para no repetirlos. */
  takeReminders(now: Date, daysBefore: number): Reminder[] {
    if (this.currentStatus !== 'active' && this.currentStatus !== 'overdue') {
      return [];
    }
    return this.installmentList.flatMap((installment) => {
      const { number, dueAt } = installment.toData();
      const kind = reminderKind(dayNumber(dueAt) - dayNumber(now), daysBefore);
      if (!installment.isUnpaid() || !kind || !installment.addReminder(kind)) {
        return [];
      }
      return [
        { installment: number, kind, amount: installment.amountDue(), dueAt },
      ];
    });
  }

  private close(status: 'returned' | 'cancelled', now: Date): void {
    for (const installment of this.installmentList) installment.cancel();
    this.currentStatus = status;
    this.closedAt = now;
  }

  private unpaidPrincipal(): Money {
    return Money.sum(
      this.installmentList
        .filter((installment) => installment.isUnpaid())
        .map((installment) => installment.toData().amount),
      this.total.currency,
    );
  }

  private sum(select: (installment: InstallmentData) => Money): Money {
    return Money.sum(this.installments.map(select), this.total.currency);
  }

  private find(number: number): Installment {
    const installment = this.installmentList[number - 1];
    if (!installment) {
      throw new InstallmentNotPayableError('La cuota no existe.');
    }
    return installment;
  }
}

function reminderKind(
  daysLeft: number,
  daysBefore: number,
): ReminderKind | undefined {
  if (daysLeft < 0) return 'overdue';
  if (daysLeft === 0) return 'due-today';
  return daysLeft <= daysBefore ? 'upcoming' : undefined;
}
