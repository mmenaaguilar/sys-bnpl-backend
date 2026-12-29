import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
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

  async findUndelivered(): Promise<Notice[]> {
    return [...this.notices.values()]
      .filter(({ deliveredAt }) => !deliveredAt)
      .map((data) => Notice.restore(data));
  }
}
