import type { Page } from '../../../kernel/batches.js';
import type { Notice } from '../domain/notice/notice.js';

export const NOTICE_REPOSITORY = Symbol('NoticeRepository');

export interface NoticeRepository {
  save(notice: Notice): Promise<void>;
  findById(id: string): Promise<Notice | undefined>;
  findByOrders(orderIds: readonly string[]): Promise<Notice[]>;
  /** Los `id` sin entregar que ya toca enviar. */
  findDue(now: Date, maxFailures: number, page: Page): Promise<string[]>;
}
