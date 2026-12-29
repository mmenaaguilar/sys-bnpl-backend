import { Controller, Get } from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import { RiskService } from '../../risk.service.js';

/** Cada cliente ve solo su propio perfil. */
@Controller('credit-profile')
export class CreditProfileController {
  constructor(private readonly risk: RiskService) {}

  @AllowRoles('customer')
  @Get()
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.risk.getProfile(user.id);
  }
}
