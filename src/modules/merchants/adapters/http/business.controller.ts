import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import type { MerchantSettings } from '../../domain/merchant/merchant.model.js';
import { MerchantActivityService } from '../../merchant-activity.service.js';
import { MerchantAccountsService } from '../../merchant-accounts.service.js';

const MAX_TEXT_LENGTH = 500;
const MAX_ORIGINS = 20;

/** Tiendas de quien inició sesión. */
@AllowRoles('customer')
@Controller('business/merchants')
export class BusinessController {
  constructor(
    private readonly accounts: MerchantAccountsService,
    private readonly activity: MerchantActivityService,
  ) {}

  @Get()
  findOwn(@CurrentUser() user: AuthenticatedUser) {
    return this.accounts.findOwn(user.id);
  }

  @Post()
  register(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.accounts.register(user.id, parseSettings(body));
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.update(user.id, id, parseSettings(body));
  }

  @Get(':id/activity')
  getActivity(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.activity.get(user.id, id);
  }

  @Post(':id/notices/:noticeId/resend')
  @HttpCode(204)
  resendNotice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('noticeId') noticeId: string,
  ) {
    return this.activity.resendNotice(user.id, id, noticeId);
  }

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
