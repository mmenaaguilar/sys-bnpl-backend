import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import { MerchantAccountsService } from '../../merchant-accounts.service.js';

/** Aprobación y suspensión de tiendas. Nunca muestra sus claves. */
@AllowRoles('admin')
@Controller('admin/merchants')
export class AdminMerchantsController {
  constructor(private readonly accounts: MerchantAccountsService) {}

  @Get()
  findAll() {
    return this.accounts.findAll();
  }

  @Post(':id/activate')
  @HttpCode(200)
  activate(@Param('id') id: string) {
    return this.accounts.activate(id);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(@Param('id') id: string) {
    return this.accounts.suspend(id);
  }
}
