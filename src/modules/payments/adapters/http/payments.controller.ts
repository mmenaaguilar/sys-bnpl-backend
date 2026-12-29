import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import { ChangePaymentMethod } from '../../use-cases/change-payment-method/change-payment-method.js';
import { GetPaymentHistory } from '../../use-cases/get-payment-history/get-payment-history.js';

@AllowRoles('customer')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly changePaymentMethod: ChangePaymentMethod,
    private readonly getPaymentHistory: GetPaymentHistory,
  ) {}

  @Get(':reference')
  async history(
    @Param('reference') reference: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const history = await this.getPaymentHistory.execute(reference, user.id);
    if (!history) throw new NotFoundException('El pago no existe.');
    return history;
  }

  @Post(':reference/method')
  @HttpCode(200)
  changeMethod(
    @Param('reference') reference: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body?: { method?: unknown },
  ) {
    if (typeof body?.method !== 'string') {
      throw new BadRequestException('Indica el medio de pago.');
    }
    return this.changePaymentMethod.execute({
      reference,
      customerId: user.id,
      method: body.method,
    });
  }
}
