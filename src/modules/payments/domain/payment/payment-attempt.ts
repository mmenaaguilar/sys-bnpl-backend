import type { Money } from '../../../../kernel/money/money.js';
import { InvalidAttemptStateError } from './payment.errors.js';
import type { NewAttempt, PaymentAttemptData } from './payment.model.js';

/** Intento de cobrar un pago con un medio. Solo lo modifica `Payment`. */
export class PaymentAttempt {
  private constructor(private data: PaymentAttemptData) {}

  static start(attempt: NewAttempt, amount: Money): PaymentAttempt {
    return new PaymentAttempt({
      ...attempt,
      amount,
      charge: attempt.exchangeRate?.convert(amount) ?? amount,
      status: 'created',
    });
  }

  static restore(data: PaymentAttemptData): PaymentAttempt {
    return new PaymentAttempt(data);
  }

  get id(): string {
    return this.data.id;
  }

  toData(): PaymentAttemptData {
    return {
      ...this.data,
      startedAt: new Date(this.data.startedAt),
      expiresAt: new Date(this.data.expiresAt),
    };
  }

  isOpen(): boolean {
    return ['created', 'processing', 'uncertain'].includes(this.data.status);
  }

  isExpired(now: Date): boolean {
    return now >= this.data.expiresAt;
  }

  /** Anota la consulta, o devuelve `false` si hubo otra hace muy poco. */
  startCheck(now: Date, intervalSeconds: number): boolean {
    const { checkedAt } = this.data;
    if (
      checkedAt &&
      now.getTime() - checkedAt.getTime() < intervalSeconds * 1000
    ) {
      return false;
    }
    this.data = { ...this.data, checkedAt: now };
    return true;
  }

  /** La pasarela creó el cobro y espera al cliente. */
  process(gatewayCode?: string, paymentUrl?: string): void {
    this.assertOpen();
    this.data = {
      ...this.data,
      status: 'processing',
      gatewayCode: gatewayCode ?? this.data.gatewayCode,
      paymentUrl: paymentUrl ?? this.data.paymentUrl,
    };
  }

  /** Admite un intento rechazado o cerrado, porque el dinero ya se cobró. */
  approve(gatewayCode: string): void {
    this.data = {
      ...this.data,
      status: 'approved',
      gatewayCode,
      reason: undefined,
    };
  }

  reject(reason: string): void {
    this.assertOpen();
    this.data = { ...this.data, status: 'rejected', reason };
  }

  markUncertain(): void {
    this.assertOpen();
    this.data = { ...this.data, status: 'uncertain' };
  }

  close(): void {
    this.assertOpen();
    this.data = { ...this.data, status: 'closed' };
  }

  /** Anota un problema que debe revisar una persona. Indica si es nuevo. */
  flag(reason: string): boolean {
    const isNew = this.data.reason !== reason;
    this.data = {
      ...this.data,
      status: this.isOpen() ? 'uncertain' : this.data.status,
      reason,
    };
    return isNew;
  }

  assignRefund(refundId: string): void {
    this.data = { ...this.data, refundId };
  }

  private assertOpen(): void {
    if (!this.isOpen()) throw new InvalidAttemptStateError();
  }
}
