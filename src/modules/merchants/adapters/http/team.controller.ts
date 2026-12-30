import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { AllowRoles } from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import { MerchantTeamService } from '../../merchant-team.service.js';

/** Colaboradores de una tienda e invitaciones. */
@Controller('business')
export class TeamController {
  constructor(private readonly team: MerchantTeamService) {}

  @AllowRoles('owner')
  @Get('merchants/:id/team')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.team.get(user.id, id);
  }

  @AllowRoles('owner')
  @Post('merchants/:id/invitations')
  invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { email } = (body ?? {}) as Record<string, unknown>;
    if (typeof email !== 'string') {
      throw new BadRequestException('El campo email no es válido.');
    }
    return this.team.invite(user.id, id, email);
  }

  @AllowRoles('owner')
  @Delete('merchants/:id/invitations/:invitationId')
  @HttpCode(204)
  cancelInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.team.cancelInvitation(user.id, id, invitationId);
  }

  @AllowRoles('collaborator')
  @Delete('merchants/:id/collaborators/:accountId')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('accountId') accountId: string,
  ) {
    return this.team.remove(user.id, id, accountId);
  }

  @AllowRoles('customer')
  @Get('invitations/:id')
  getInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.team.getInvitation(user.id, id);
  }

  @AllowRoles('customer')
  @Post('invitations/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.team.accept(user.id, id);
  }
}
