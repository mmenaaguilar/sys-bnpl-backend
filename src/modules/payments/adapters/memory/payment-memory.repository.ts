import { Injectable } from '@nestjs/common';
import { pageOf } from '../../../../infrastructure/adapters/memory.page.js';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { Page } from '../../../../kernel/batches.js';
import type { PaymentRepository } from '../../contracts/payment-repository.interface.js';
import type { PaymentData } from '../../domain/payment/payment.model.js';
import { Payment } from '../../domain/payment/payment.js';

@Injectable()
export class PaymentMemoryRepository implements PaymentRepository {
  private readonly payments = new Map<string, PaymentData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(payment: Payment): Promise<void> {
    const { reference } = payment;
    const previous = this.payments.get(reference);
    this.unitOfWork.onRollback(() => {
      if (previous) this.payments.set(reference, previous);
      else this.payments.delete(reference);
    });
    this.payments.set(reference, payment.toData());
  }

  async findByReference(reference: string): Promise<Payment | undefined> {
    const data = this.payments.get(reference);
    return data && Payment.restore(data);
  }

  async findByAttempt(attemptId: string): Promise<Payment | undefined> {
    const data = [...this.payments.values()].find(({ attempts }) =>
      attempts.some(({ id }) => id === attemptId),
    );
    return data && Payment.restore(data);
  }

  async findToVerify(now: Date, page: Page): Promise<string[]> {
    return this.pageWhere((data) => {
      const attempt = Payment.restore(data).openAttempt;
      return (
        attempt !== undefined &&
        (attempt.status === 'uncertain' || now >= attempt.expiresAt)
      );
    }, page);
  }

  async findToApply(page: Page): Promise<string[]> {
    return this.pageWhere(
      ({ paidBy, appliedAt }) => Boolean(paidBy) && !appliedAt,
      page,
    );
  }

  private pageWhere(
    matches: (payment: PaymentData) => boolean,
    page: Page,
  ): string[] {
    const found = [...this.payments.values()].filter(matches);
    return pageOf(
      found.map(({ reference }) => reference),
      page,
    );
  }
}
