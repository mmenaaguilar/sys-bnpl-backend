import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { CreditRepository } from '../../contracts/credit-repository.interface.js';
import type { CreditData } from '../../domain/credit/credit.model.js';
import { Credit } from '../../domain/credit/credit.js';

const OPEN_STATUSES = ['pending', 'active', 'overdue', 'written-off'];

@Injectable()
export class CreditMemoryRepository implements CreditRepository {
  private readonly credits = new Map<string, CreditData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(credit: Credit): Promise<void> {
    const previous = this.credits.get(credit.id);
    this.unitOfWork.onRollback(() => {
      if (previous) this.credits.set(credit.id, previous);
      else this.credits.delete(credit.id);
    });
    this.credits.set(credit.id, credit.toData());
  }

  async findById(id: string): Promise<Credit | undefined> {
    const data = this.credits.get(id);
    return data && Credit.restore(data);
  }

  async findByOrder(orderId: string): Promise<Credit | undefined> {
    return this.filter((credit) => credit.orderId === orderId)[0];
  }

  async findByCustomer(customerId: string): Promise<Credit[]> {
    return this.filter((credit) => credit.customerId === customerId);
  }

  async findOpen(): Promise<Credit[]> {
    return this.filter(({ status }) => OPEN_STATUSES.includes(status));
  }

  async findClosedSince(date: Date): Promise<Credit[]> {
    return this.filter(
      ({ closedAt }) => closedAt !== undefined && closedAt >= date,
    );
  }

  private filter(matches: (credit: CreditData) => boolean): Credit[] {
    return [...this.credits.values()]
      .filter(matches)
      .map((data) => Credit.restore(data));
  }
}
