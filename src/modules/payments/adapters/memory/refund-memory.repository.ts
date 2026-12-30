import { Injectable } from '@nestjs/common';
import { pageOf } from '../../../../infrastructure/adapters/memory.page.js';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { Page } from '../../../../kernel/batches.js';
import type { RefundRepository } from '../../contracts/refund-repository.interface.js';
import type { RefundData } from '../../domain/refund/refund.model.js';
import { Refund } from '../../domain/refund/refund.js';

@Injectable()
export class RefundMemoryRepository implements RefundRepository {
  private readonly refunds = new Map<string, RefundData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(refund: Refund): Promise<void> {
    const { id } = refund;
    const previous = this.refunds.get(id);
    this.unitOfWork.onRollback(() => {
      if (previous) this.refunds.set(id, previous);
      else this.refunds.delete(id);
    });
    this.refunds.set(id, refund.toData());
  }

  async findById(id: string): Promise<Refund | undefined> {
    const data = this.refunds.get(id);
    return data && Refund.restore(data);
  }

  async findByReference(reference: string): Promise<Refund[]> {
    return this.filter((refund) => refund.reference === reference);
  }

  async findToSend(maxFailures: number, page: Page): Promise<string[]> {
    const refunds = this.filter((data) =>
      Refund.restore(data).canBeSent(maxFailures),
    );
    return pageOf(
      refunds.map(({ id }) => id),
      page,
    );
  }

  async findToApply(page: Page): Promise<string[]> {
    const refunds = this.filter(
      ({ status, kind, appliedAt }) =>
        status === 'completed' && kind === 'return' && !appliedAt,
    );
    return pageOf(
      refunds.map(({ id }) => id),
      page,
    );
  }

  private filter(matches: (refund: RefundData) => boolean): Refund[] {
    return [...this.refunds.values()]
      .filter(matches)
      .map((data) => Refund.restore(data));
  }
}
