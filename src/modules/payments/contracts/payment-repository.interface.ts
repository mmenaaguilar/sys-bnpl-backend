import type { Page } from '../../../kernel/batches.js';
import type { Payment } from '../domain/payment/payment.js';

export const PAYMENT_REPOSITORY = Symbol('PaymentRepository');

export interface PaymentRepository {
  save(payment: Payment): Promise<void>;
  findByReference(reference: string): Promise<Payment | undefined>;
  findByAttempt(attemptId: string): Promise<Payment | undefined>;
  /** Referencias con un intento abierto que ya venció o quedó incierto. */
  findToVerify(now: Date, page: Page): Promise<string[]>;
  /** Referencias de pagos cobrados que nadie ha aplicado aún. */
  findToApply(page: Page): Promise<string[]>;
}
