import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DevelopmentAuthGuard } from './shared/auth/development-auth.guard.js';
import { SharedModule } from './shared/shared.module.js';

@Module({
  imports: [SharedModule],
  // Provisional: el módulo `auth` reemplazará este guard por el de tokens.
  providers: [{ provide: APP_GUARD, useClass: DevelopmentAuthGuard }],
})
export class AppModule {}
