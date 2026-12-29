import { randomBytes } from 'node:crypto';
import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Query,
  Redirect,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { environment } from '../../../../config/environment.js';
import { Public } from '../../../../infrastructure/auth/access.decorators.js';
import { AuthService } from '../../auth.service.js';
import {
  IDENTITY_PROVIDER,
  type IdentityProvider,
  type SignInChallenge,
} from '../../contracts/identity-provider.interface.js';
import { UnconfirmedIdentityError } from '../../domain/account/account.errors.js';
import {
  readCookie,
  sessionCookieOptions,
  setSessionCookie,
} from './session-cookie.js';

const CHALLENGE_COOKIE = 'sys-bnpl-google';
const CHALLENGE_MINUTES = 10;
const MAX_PATH_LENGTH = 300;

interface StoredChallenge extends SignInChallenge {
  readonly returnTo: string;
}

const random = () => randomBytes(32).toString('base64url');

/** Ida a Google y regreso. Siempre termina en la página de entrada del front. */
@Public()
@Controller('auth/google')
export class GoogleController {
  constructor(
    private readonly auth: AuthService,
    @Inject(IDENTITY_PROVIDER)
    private readonly google: IdentityProvider | null,
  ) {}

  @Get()
  @Redirect()
  start(
    @Query('returnTo') returnTo: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!this.google) throw new NotFoundException('Google no está activo.');
    const challenge: StoredChallenge = {
      state: random(),
      nonce: random(),
      codeVerifier: random(),
      returnTo: readPath(returnTo),
    };
    response.cookie(
      CHALLENGE_COOKIE,
      Buffer.from(JSON.stringify(challenge)).toString('base64url'),
      { ...sessionCookieOptions(), maxAge: CHALLENGE_MINUTES * 60_000 },
    );
    return { url: this.google.authorizationUrl(challenge) };
  }

  @Get('callback')
  @Redirect()
  async finish(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const challenge = readChallenge(request);
    response.clearCookie(CHALLENGE_COOKIE, sessionCookieOptions());
    const returnTo = challenge?.returnTo ?? '';
    if (
      !this.google ||
      !challenge ||
      challenge.state !== state ||
      typeof code !== 'string'
    ) {
      return loginPage(returnTo, 'failed');
    }
    const identity = await this.google.identify(code, challenge);
    if (!identity) return loginPage(returnTo, 'failed');
    try {
      setSessionCookie(response, await this.auth.signInWithIdentity(identity));
      return loginPage(returnTo);
    } catch (error) {
      if (!(error instanceof UnconfirmedIdentityError)) throw error;
      return loginPage(returnTo, 'unconfirmed');
    }
  }
}

function loginPage(returnTo: string, google?: 'failed' | 'unconfirmed') {
  const search = new URLSearchParams({
    ...(returnTo && { returnTo }),
    ...(google && { google }),
  });
  return { url: `${environment.frontUrl}/login?${search}` };
}

/** Solo páginas del propio front. */
function readPath(value: unknown): string {
  const isPath = typeof value === 'string' && /^\/(?![/\\])/.test(value);
  return isPath && value.length <= MAX_PATH_LENGTH ? value : '';
}

function readChallenge(request: Request): StoredChallenge | undefined {
  try {
    const cookie = readCookie(request, CHALLENGE_COOKIE) ?? '';
    const value = JSON.parse(Buffer.from(cookie, 'base64url').toString());
    const isComplete = ['state', 'nonce', 'codeVerifier'].every(
      (field) => typeof value?.[field] === 'string' && value[field],
    );
    return isComplete
      ? { ...value, returnTo: readPath(value.returnTo) }
      : undefined;
  } catch {
    return undefined;
  }
}
