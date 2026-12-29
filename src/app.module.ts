import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './infrastructure/auth/auth.guard.js';
import { DomainErrorFilter } from './infrastructure/http/domain-error.filter.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { AccountingModule } from './modules/accounting/index.js';
import { AuthModule } from './modules/auth/index.js';
import { CreditsModule } from './modules/credits/index.js';
import { MerchantsModule } from './modules/merchants/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { RiskModule } from './modules/risk/index.js';

@Module({
  imports: [
    InfrastructureModule,
    AuthModule,
    AccountingModule,
    RiskModule,
    PaymentsModule,
    MerchantsModule,
    CreditsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
})
export class AppModule {}
