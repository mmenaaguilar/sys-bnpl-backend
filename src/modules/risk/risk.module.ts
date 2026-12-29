import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
import { CreditProfileController } from './adapters/http/credit-profile.controller.js';
import { CreditProfileMemoryRepository } from './adapters/memory/credit-profile-memory.repository.js';
import { CreditProfilePostgresRepository } from './adapters/postgres/credit-profile-postgres.repository.js';
import { CREDIT_PROFILE_REPOSITORY } from './contracts/credit-profile-repository.interface.js';
import { RiskService } from './risk.service.js';

@Module({
  controllers: [CreditProfileController],
  providers: [
    RiskService,
    persisted(
      CREDIT_PROFILE_REPOSITORY,
      CreditProfileMemoryRepository,
      CreditProfilePostgresRepository,
    ),
  ],
  exports: [RiskService],
})
export class RiskModule {}
