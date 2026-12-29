import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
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

  async findWithOpenAttempt(): Promise<Payment[]> {
    return [...this.payments.values()]
      .map((data) => Payment.restore(data))
      .filter(({ openAttempt }) => openAttempt);
  }
}
