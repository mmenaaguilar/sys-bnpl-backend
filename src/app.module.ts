import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DevelopmentAuthGuard } from './infrastructure/auth/development-auth.guard.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';

@Module({
  imports: [InfrastructureModule],
  // Provisional: el módulo `auth` reemplazará este guard por el de tokens.
  providers: [{ provide: APP_GUARD, useClass: DevelopmentAuthGuard }],
})
export class AppModule {}
