import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, Request } from 'express';
import { environment } from '../../../../config/environment.js';

export const SESSION_COOKIE = 'sys-bnpl-session';

/** JavaScript no puede leerla y otras webs no pueden enviarla. */
export const sessionCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: environment.frontUrl.startsWith('https:'),
  path: '/',
});

export function readSessionCookie(request: Request): string | undefined {
  const prefix = `${SESSION_COOKIE}=`;
  return request
    .header('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}

/** El navegador indica desde qué web se envió la petición. */
export function assertOwnOrigin(request: Request): void {
  const origin = request.header('origin');
  if (origin && origin !== new URL(environment.frontUrl).origin) {
    throw new ForbiddenException('La petición viene de otra web.');
  }
}
