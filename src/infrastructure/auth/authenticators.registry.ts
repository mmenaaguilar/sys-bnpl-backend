import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type {
  Authenticator,
  Authenticators,
} from '../contracts/authenticator.interface.js';
import type { AuthenticatedUser } from './authenticated-user.js';

@Injectable()
export class AuthenticatorsRegistry implements Authenticators {
  private readonly authenticators: Authenticator[] = [];

  register(authenticator: Authenticator): void {
    this.authenticators.push(authenticator);
  }

  /** Usa la primera credencial válida. */
  async authenticate(request: Request): Promise<AuthenticatedUser | undefined> {
    for (const authenticator of this.authenticators) {
      const user = await authenticator.authenticate(request);
      if (user) return user;
    }
    return undefined;
  }
}
