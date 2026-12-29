import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
import { AccountingModule } from '../accounting/index.js';
import { MerchantKeyAuthenticator } from './adapters/http/merchant-key.authenticator.js';
import { MerchantsListener } from './adapters/events/merchants.listener.js';
import { MerchantsController } from './adapters/http/merchants.controller.js';
import { MerchantsJobs } from './adapters/jobs/merchants.jobs.js';
import { readDemoMerchants } from './adapters/memory/demo-merchants.js';
import { MerchantMemoryRepository } from './adapters/memory/merchant-memory.repository.js';
import { NoticeMemoryRepository } from './adapters/memory/notice-memory.repository.js';
import { OrderPostgresRepository } from './adapters/postgres/order-postgres.repository.js';
import { NoticePostgresRepository } from './adapters/postgres/notice-postgres.repository.js';
import { OrderMemoryRepository } from './adapters/memory/order-memory.repository.js';
import { MerchantWebhookSender } from './adapters/webhook/merchant-webhook.sender.js';
import { MERCHANT_REPOSITORY } from './contracts/merchant-repository.interface.js';
import { MERCHANT_WEBHOOK } from './contracts/merchant-webhook.interface.js';
import { NOTICE_REPOSITORY } from './contracts/notice-repository.interface.js';
import { ORDER_REPOSITORY } from './contracts/order-repository.interface.js';
import { MerchantsService } from './merchants.service.js';

@Module({
  imports: [AccountingModule],
  controllers: [MerchantsController],
  providers: [
    MerchantsService,
    MerchantsJobs,
    MerchantKeyAuthenticator,
    MerchantsListener,
    {
      provide: MERCHANT_REPOSITORY,
      useFactory: () => new MerchantMemoryRepository(readDemoMerchants()),
    },
    persisted(ORDER_REPOSITORY, OrderMemoryRepository, OrderPostgresRepository),
    persisted(
      NOTICE_REPOSITORY,
      NoticeMemoryRepository,
      NoticePostgresRepository,
    ),
    { provide: MERCHANT_WEBHOOK, useClass: MerchantWebhookSender },
  ],
  exports: [MerchantsService],
})
export class MerchantsModule {}
