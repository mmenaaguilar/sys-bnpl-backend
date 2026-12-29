import type { Payment } from '../domain/payment/payment.js';

export const PAYMENT_REPOSITORY = Symbol('PaymentRepository');

export interface PaymentRepository {
  save(payment: Payment): Promise<void>;
  findByReference(reference: string): Promise<Payment | undefined>;
  findByAttempt(attemptId: string): Promise<Payment | undefined>;
  findWithOpenAttempt(): Promise<Payment[]>;
}
