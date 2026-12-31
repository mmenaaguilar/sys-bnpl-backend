import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import type {
  Company,
  MerchantSettings,
} from '../../domain/merchant/merchant.model.js';
import { ActivityService } from '../../services/activity/activity.service.js';
import { StoresService } from '../../services/stores/stores.service.js';
import { parseOrderQuery } from './order-query.js';

const MAX_TEXT_LENGTH = 500;
const MAX_ORIGINS = 20;

/** Tiendas que maneja quien inició sesión, propias o como colaborador. */
@AllowRoles('owner')
@Controller('business/merchants')
export class BusinessController {
  constructor(
    private readonly accounts: StoresService,
    private readonly activity: ActivityService,
  ) {}

  @AllowRoles('collaborator')
  @Get()
  findManaged(@CurrentUser() user: AuthenticatedUser) {
    return this.accounts.findManagedBy(user.id);
  }

  /** Con la primera, un cliente pasa a ser dueño. Las direcciones son opcionales. */
  @AllowRoles('customer')
  @Post()
  register(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const data = (body ?? {}) as Record<string, unknown>;
    return this.accounts.register(user.id, {
      ...parseSettings({ returnOrigins: [], webhookUrl: '', ...data }),
      company: parseCompany(data.company),
    });
  }

  @Put(':id/company')
  updateCompany(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.updateCompany(user.id, id, parseCompany(body));
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.accounts.close(user.id, id);
  }

  @AllowRoles('collaborator')
  @Put(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.update(user.id, id, parseSettings(body));
  }

  @AllowRoles('collaborator')
  @Get(':id/activity')
  getActivity(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.activity.get(user.id, id);
  }

  @AllowRoles('collaborator')
  @Get(':id/orders')
  getOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.activity.getOrders(user.id, id, parseOrderQuery(query));
  }

  @AllowRoles('collaborator')
  @Post(':id/notices/:noticeId/resend')
  @HttpCode(204)
  resendNotice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('noticeId') noticeId: string,
  ) {
    return this.activity.resendNotice(user.id, id, noticeId);
  }

  @AllowRoles('collaborator')
  @Post(':id/test-notice')
  @HttpCode(200)
  sendTest(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.activity.sendTest(user.id, id);
  }

  @Post(':id/key')
  @HttpCode(200)
  changeKey(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.accounts.changeKey(user.id, id);
  }

  @Post(':id/webhook-secret')
  @HttpCode(200)
  changeWebhookSecret(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.accounts.changeWebhookSecret(user.id, id);
  }
}

function parseCompany(body: unknown): Company {
  const data = (body ?? {}) as Record<string, unknown>;
  const text = (field: keyof Company): string => {
    const value = data[field];
    if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) {
      throw new BadRequestException(`El campo ${field} no es válido.`);
    }
    return value;
  };
  return {
    ruc: text('ruc'),
    legalName: text('legalName'),
    address: text('address'),
    phone: text('phone'),
  };
}

function parseSettings(body: unknown): MerchantSettings {
  const data = (body ?? {}) as Record<string, unknown>;
  const isText = (value: unknown): value is string =>
    typeof value === 'string' && value.length <= MAX_TEXT_LENGTH;
  const { name, returnOrigins, webhookUrl } = data;
  if (!isText(name)) {
    throw new BadRequestException('El campo name no es válido.');
  }
  if (!isText(webhookUrl)) {
    throw new BadRequestException('El campo webhookUrl no es válido.');
  }
  if (
    !Array.isArray(returnOrigins) ||
    returnOrigins.length > MAX_ORIGINS ||
    !returnOrigins.every(isText)
  ) {
    throw new BadRequestException('El campo returnOrigins no es válido.');
  }
  return { name, returnOrigins, webhookUrl };
}
