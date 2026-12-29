import type { Notice } from '../domain/notice/notice.js';

export const NOTICE_REPOSITORY = Symbol('NoticeRepository');

export interface NoticeRepository {
  save(notice: Notice): Promise<void>;
  /** Todos los que no se han entregado. */
  findUndelivered(): Promise<Notice[]>;
}
