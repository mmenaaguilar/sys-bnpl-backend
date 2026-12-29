import { Module } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../infrastructure/adapters/memory.unit-of-work.js';
import { AccountingModule } from '../accounting/index.js';
import { MERCHANT_WEBHOOK } from './merchant-webhook.interface.js';
import { MerchantWebhookSender } from './merchant-webhook.sender.js';
import { MerchantsController } from './merchants.controller.js';
import { readDemoMerchant } from './merchants.demo.js';
import { MerchantsJobs } from './merchants.jobs.js';
import { MerchantsRepository } from './merchants.repository.js';
import { MerchantsService } from './merchants.service.js';

@Module({
  imports: [AccountingModule],
  controllers: [MerchantsController],
  providers: [
    MerchantsService,
    MerchantsJobs,
    { provide: MERCHANT_WEBHOOK, useClass: MerchantWebhookSender },
    {
      provide: MerchantsRepository,
      useFactory: (unitOfWork: MemoryUnitOfWork) =>
        new MerchantsRepository(unitOfWork, readDemoMerchant()),
      inject: [MemoryUnitOfWork],
    },
  ],
  exports: [MerchantsService],
})
export class MerchantsModule {}
