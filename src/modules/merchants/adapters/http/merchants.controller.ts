import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AllowRoles,
  Public,
} from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import { Money } from '../../../../kernel/money/money.js';
import type { NewOrder } from '../../domain/order/order.model.js';
import { SalesService } from '../../services/sales/sales.service.js';

const MAX_TEXT_LENGTH = 500;

@Controller()
export class MerchantsController {
  constructor(private readonly merchants: SalesService) {}

  /** Lo llama el servidor de la tienda, que se identifica con su clave. */
  @Public()
  @Post('orders')
  @HttpCode(200)
  async registerOrder(
    @Headers('x-merchant-key') key?: string,
    @Body() body?: unknown,
  ) {
    const merchant = key ? await this.merchants.authenticate(key) : undefined;
    if (!merchant) throw new UnauthorizedException('Clave de tienda inválida.');
    return this.merchants.registerOrder(merchant, parseOrder(body));
  }

  @AllowRoles('customer')
  @Get('orders/:id')
  async getOrder(@Param('id') id: string) {
    const order = await this.merchants.getOrder(id);
    if (!order) throw new NotFoundException('El pedido no existe.');
    return order;
  }

  @AllowRoles('merchant')
  @Get('settlements')
  getSettlements(@CurrentUser() user: AuthenticatedUser) {
    return this.merchants.getSettlements(user.id);
  }
}

function parseOrder(body: unknown): NewOrder {
  const data = (body ?? {}) as Record<string, unknown>;
  const text = (field: string): string => {
    const value = data[field];
    if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) {
      throw new BadRequestException(`El campo ${field} no es válido.`);
    }
    return value;
  };
  if (typeof data.amountCents !== 'number') {
    throw new BadRequestException('El campo amountCents no es válido.');
  }
  return {
    merchantOrderId: text('merchantOrderId'),
    amount: Money.of(data.amountCents, 'PEN'),
    description: text('description'),
    successUrl: text('successUrl'),
    cancelUrl: text('cancelUrl'),
  };
}
