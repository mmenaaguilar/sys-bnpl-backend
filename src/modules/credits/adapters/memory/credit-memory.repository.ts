import { Injectable } from '@nestjs/common';
import { pageOf } from '../../../../infrastructure/adapters/memory.page.js';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { Page } from '../../../../kernel/batches.js';
import { Money } from '../../../../kernel/money/money.js';
import type {
  ActiveCreditTotals,
  CreditFilter,
  CreditPage,
  CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import type { CreditData } from '../../domain/credit/credit.model.js';
import { Credit } from '../../domain/credit/credit.js';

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

  async findPage(
    customerId: string,
    { offset, limit, orderId, ids }: CreditFilter,
  ): Promise<CreditPage> {
    const found = this.filter(
      (credit) =>
        credit.customerId === customerId &&
        (!orderId || credit.orderId === orderId) &&
        (!ids || ids.includes(credit.id)),
    ).toReversed();
    return {
      credits: found.slice(offset, offset + limit),
      total: found.length,
    };
  }

  async sumActive(): Promise<ActiveCreditTotals> {
    const credits = this.filter(({ status }) =>
      ['active', 'overdue'].includes(status),
    );
    const sum = (select: (credit: Credit) => Money) =>
      Money.sum(credits.map(select), 'PEN');
    return {
      activeCredits: credits.length,
      overdueCredits: credits.filter(({ status }) => status === 'overdue')
        .length,
      outstanding: sum((credit) => credit.outstandingBalance()),
      overdue: sum((credit) => credit.overdueBalance()),
    };
  }

  async findNotStarted(createdUntil: Date, page: Page): Promise<string[]> {
    return this.pageWhere(
      ({ status, createdAt }) =>
        status === 'pending' && createdAt <= createdUntil,
      page,
    );
  }

  /** Lo prueba sobre una copia: así decide la misma regla que lo aplica. */
  async findNewlyOverdue(now: Date, page: Page): Promise<string[]> {
    return this.pageWhere((credit) => {
      const isNew = credit.updateOverdue(now);
      return isNew || credit.writeOff(now) !== undefined;
    }, page);
  }

  /** Lo prueba sobre una copia: así decide la misma regla que lo aplica. */
  async findToRemind(
    now: Date,
    daysBefore: number,
    page: Page,
  ): Promise<string[]> {
    return this.pageWhere(
      (credit) => credit.takeReminders(now, daysBefore).length > 0,
      page,
    );
  }

  private pageWhere(matches: (copy: Credit) => boolean, page: Page): string[] {
    const found = this.filter(() => true).filter(matches);
    return pageOf(
      found.map(({ id }) => id),
      page,
    );
  }

  private filter(matches: (credit: CreditData) => boolean): Credit[] {
    return [...this.credits.values()]
      .filter(matches)
      .map((data) => Credit.restore(data));
  }
}
