import type { DomainEvent } from '../../../../kernel/domain-event.js';

export const NOTICE_READY = 'merchants.notice-ready';

/** Hay un aviso guardado que ya se puede enviar a su tienda. */
export interface NoticeReady extends DomainEvent {
  readonly name: typeof NOTICE_READY;
}
