import { Module } from '@nestjs/common';
import { CreditProfileMemoryRepository } from './adapters/memory/credit-profile-memory.repository.js';
import { CREDIT_PROFILE_REPOSITORY } from './contracts/credit-profile-repository.interface.js';
import { RiskService } from './risk.service.js';

@Module({
  providers: [
    RiskService,
    {
      provide: CREDIT_PROFILE_REPOSITORY,
      useClass: CreditProfileMemoryRepository,
    },
  ],
  exports: [RiskService],
})
export class RiskModule {}
