import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import { GetMyCredits } from '../../use-cases/get-my-credits/get-my-credits.js';
import { GetPortfolio } from '../../use-cases/get-portfolio/get-portfolio.js';
import { RequestCredit } from '../../use-cases/request-credit/request-credit.js';
import { RequestReturn } from '../../use-cases/request-return/request-return.js';
import { StartInstallmentPayment } from '../../use-cases/start-installment-payment/start-installment-payment.js';
import { parseCreditQuery } from './credit-query.js';

@Controller()
export class CreditsController {
  constructor(
    private readonly requestCredit: RequestCredit,
    private readonly startInstallmentPayment: StartInstallmentPayment,
    private readonly requestReturn: RequestReturn,
    private readonly getMyCredits: GetMyCredits,
    private readonly getPortfolio: GetPortfolio,
  ) {}

  @AllowRoles('customer')
  @Get('orders/:orderId/quote')
  quote(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.requestCredit.quote(user.id, orderId);
  }

  @AllowRoles('merchant')
  @Post('orders/:orderId/return')
  @HttpCode(204)
  async returnPurchase(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.requestReturn.execute(user.id, orderId);
  }

  @AllowRoles('customer')
  @Post('credits')
  @HttpCode(200)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body?: { orderId?: unknown; acceptsTerms?: unknown },
  ) {
    if (typeof body?.orderId !== 'string') {
      throw new BadRequestException('Indica el pedido.');
    }
    const creditId = await this.requestCredit.execute({
      customerId: user.id,
      orderId: body.orderId,
      acceptsTerms: body.acceptsTerms === true,
    });
    return { creditId };
  }

  @AllowRoles('customer')
  @Get('credits')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, unknown>,
  ) {
    return this.getMyCredits.execute(user.id, parseCreditQuery(query));
  }

  @AllowRoles('admin')
  @Get('credits/portfolio')
  portfolio() {
    return this.getPortfolio.execute();
  }

  @AllowRoles('customer')
  @Get('credits/:id')
  async detail(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const credit = await this.getMyCredits.findOne(user.id, id);
    if (!credit) throw new NotFoundException('El crédito no existe.');
    return credit;
  }

  @AllowRoles('customer')
  @Post('credits/:id/installments/:number/payment')
  @HttpCode(200)
  pay(
    @Param('id') creditId: string,
    @Param('number', ParseIntPipe) number: number,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body?: { method?: unknown },
  ) {
    if (typeof body?.method !== 'string') {
      throw new BadRequestException('Indica el medio de pago.');
    }
    return this.startInstallmentPayment.execute({
      creditId,
      customerId: user.id,
      number,
      method: body.method,
    });
  }
}
