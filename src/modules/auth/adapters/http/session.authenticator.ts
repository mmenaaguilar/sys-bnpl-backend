import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../../../infrastructure/auth/authenticated-user.js';
import {
  type Authenticator,
  AUTHENTICATORS,
  type Authenticators,
} from '../../../../infrastructure/contracts/authenticator.interface.js';
import { AuthService } from '../../auth.service.js';
import { assertOwnOrigin, readSessionCookie } from './session-cookie.js';

/** Identifica a clientes y administradores por su cookie. */
@Injectable()
export class SessionAuthenticator implements Authenticator, OnModuleInit {
  constructor(
    private readonly auth: AuthService,
    @Inject(AUTHENTICATORS) private readonly authenticators: Authenticators,
  ) {}

  onModuleInit(): void {
    this.authenticators.register(this);
  }

  async authenticate(request: Request): Promise<AuthenticatedUser | undefined> {
    const token = readSessionCookie(request);
    const account = token ? await this.auth.findSession(token) : undefined;
    if (!account) return undefined;
    assertOwnOrigin(request);
    const { id, role, name } = account;
    return { id, role, needsProfile: !name };
  }
}
