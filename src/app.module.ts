import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { DevelopmentAuthGuard } from './infrastructure/auth/development-auth.guard.js';
import { DomainErrorFilter } from './infrastructure/http/domain-error.filter.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { AccountingModule } from './modules/accounting/index.js';
import { CreditsModule } from './modules/credits/index.js';
import { MerchantsModule } from './modules/merchants/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { RiskModule } from './modules/risk/index.js';

@Module({
  imports: [
    InfrastructureModule,
    AccountingModule,
    RiskModule,
    PaymentsModule,
    MerchantsModule,
    CreditsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: DevelopmentAuthGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
})
export class AppModule {}
