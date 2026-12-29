import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  AllowRoles,
  Public,
} from '../../../../infrastructure/auth/access.decorators.js';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import { CurrentUser } from '../../../../infrastructure/auth/current-user.decorator.js';
import { AuthService } from '../../auth.service.js';
import {
  assertOwnOrigin,
  readSessionCookie,
  SESSION_COOKIE,
  sessionCookieOptions,
} from './session-cookie.js';

const MAX_TEXT_LENGTH = 300;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('code')
  @HttpCode(204)
  async requestCode(@Body() body: unknown): Promise<void> {
    await this.auth.requestCode(readText(body, 'email'));
  }

  /** Con `code` o con `password`. */
  @Public()
  @Post('session')
  @HttpCode(200)
  async signIn(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    assertOwnOrigin(request);
    const email = readText(body, 'email');
    const isPassword = body !== null && Object.hasOwn(Object(body), 'password');
    const { token, expiresAt, account } = isPassword
      ? await this.auth.signInWithPassword(email, readText(body, 'password'))
      : await this.auth.signInWithCode(
          email,
          readText(body, 'code').replace(/\s/g, ''),
        );
    response.cookie(SESSION_COOKIE, token, {
      ...sessionCookieOptions(),
      expires: expiresAt,
    });
    return account;
  }

  @AllowRoles('newcomer', 'customer', 'admin')
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    const account = await this.auth.getAccount(user.id);
    if (!account) throw new NotFoundException('La cuenta no existe.');
    return account;
  }

  @AllowRoles('newcomer')
  @Post('profile')
  @HttpCode(200)
  completeProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ) {
    return this.auth.completeProfile(user.id, {
      name: readText(body, 'name'),
      dni: readText(body, 'dni'),
    });
  }

  @AllowRoles('customer', 'admin')
  @Post('password')
  @HttpCode(200)
  changePassword(@Req() request: Request, @Body() body: unknown) {
    return this.auth.changePassword(
      readSessionCookie(request) ?? '',
      readText(body, 'password'),
    );
  }

  /** También sirve si la sesión ya venció. */
  @Public()
  @Post('sign-out')
  @HttpCode(204)
  async signOut(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    assertOwnOrigin(request);
    const token = readSessionCookie(request);
    if (token) await this.auth.signOut(token);
    response.clearCookie(SESSION_COOKIE, sessionCookieOptions());
  }
}

function readText(body: unknown, field: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[field];
  if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) {
    throw new BadRequestException(`El campo ${field} no es válido.`);
  }
  return value;
}
