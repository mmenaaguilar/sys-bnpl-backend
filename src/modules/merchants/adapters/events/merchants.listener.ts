import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  EVENT_BUS,
  type EventBus,
} from '../../../../infrastructure/contracts/event-bus.interface.js';
import { ADMIN_REVOKED, type AdminRevoked } from '../../../auth/index.js';
import {
  NOTICE_READY,
  type NoticeReady,
} from '../../domain/notice/notice.events.js';
import { StoresService } from '../../services/stores/stores.service.js';
import { MerchantsJobs } from '../jobs/merchants.jobs.js';

/**
 * Envía cada aviso apenas está listo, sin hacer esperar a quien lo originó.
 * Devuelve su rol de dueño a quien deja de administrar.
 */
@Injectable()
export class MerchantsListener implements OnModuleInit {
  constructor(
    @Inject(EVENT_BUS) private readonly events: EventBus,
    private readonly jobs: MerchantsJobs,
    private readonly accounts: StoresService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe<NoticeReady>(NOTICE_READY, async () => {
      void this.jobs.runNow();
    });
    this.events.subscribe<AdminRevoked>(ADMIN_REVOKED, ({ accountId }) =>
      this.accounts.refreshRole(accountId),
    );
  }
}
