import { Injectable } from '@nestjs/common';
import { pageOf } from '../../../../infrastructure/adapters/memory.page.js';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { Page } from '../../../../kernel/batches.js';
import type { NoticeRepository } from '../../contracts/notice-repository.interface.js';
import type { NoticeData } from '../../domain/notice/notice.model.js';
import { Notice } from '../../domain/notice/notice.js';

@Injectable()
export class NoticeMemoryRepository implements NoticeRepository {
  private readonly notices = new Map<string, NoticeData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(notice: Notice): Promise<void> {
    const previous = this.notices.get(notice.id);
    this.unitOfWork.onRollback(() => {
      if (previous) this.notices.set(notice.id, previous);
      else this.notices.delete(notice.id);
    });
    this.notices.set(notice.id, notice.toData());
  }

  async findById(id: string): Promise<Notice | undefined> {
    const data = this.notices.get(id);
    return data && Notice.restore(data);
  }

  async findByOrders(orderIds: readonly string[]): Promise<Notice[]> {
    return [...this.notices.values()]
      .filter(({ orderId }) => orderIds.includes(orderId))
      .map((data) => Notice.restore(data));
  }

  async findDue(now: Date, maxFailures: number, page: Page): Promise<string[]> {
    const due = [...this.notices.values()].filter((data) =>
      Notice.restore(data).isDue(now, maxFailures),
    );
    return pageOf(
      due.map(({ id }) => id),
      page,
    );
  }
}
