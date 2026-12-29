import { InvalidRefundStateError } from './refund.errors.js';
import type { NewRefund, RefundData, RefundStatus } from './refund.model.js';

/** Devolución completa de un cobro, por el mismo medio de pago. */
export class Refund {
  private constructor(private data: RefundData) {}

  static request(refund: NewRefund): Refund {
    return new Refund({ ...refund, status: 'requested', failures: 0 });
  }

  /** Recupera un reembolso guardado. */
  static restore(data: RefundData): Refund {
    return new Refund(data);
  }

  get id(): string {
    return this.data.id;
  }

  toData(): RefundData {
    return { ...this.data, requestedAt: new Date(this.data.requestedAt) };
  }

  /** Indica si aún se debe enviar a la pasarela. */
  canBeSent(maxFailures: number): boolean {
    return this.data.status !== 'completed' && !this.hasFailedFor(maxFailures);
  }

  hasFailedFor(maxFailures: number): boolean {
    return this.data.status === 'failed' && this.data.failures >= maxFailures;
  }

  /** Repetir un envío en proceso es seguro: la pasarela reconoce el `id`. */
  send(): void {
    this.assertStatus('requested', 'processing');
    this.data = { ...this.data, status: 'processing' };
  }

  complete(refundCode: string): void {
    this.assertStatus('processing');
    this.data = {
      ...this.data,
      status: 'completed',
      refundCode,
      failureReason: undefined,
    };
  }

  fail(failureReason: string): void {
    this.assertStatus('processing');
    this.data = {
      ...this.data,
      status: 'failed',
      failures: this.data.failures + 1,
      failureReason,
    };
  }

  /** Indica si es la primera vez. */
  markApplied(now: Date): boolean {
    if (this.data.status !== 'completed' || this.data.appliedAt) return false;
    this.data = { ...this.data, appliedAt: now };
    return true;
  }

  retry(): void {
    this.assertStatus('failed');
    this.data = { ...this.data, status: 'requested' };
  }

  private assertStatus(...allowed: RefundStatus[]): void {
    if (!allowed.includes(this.data.status)) {
      throw new InvalidRefundStateError();
    }
  }
}
