import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  AUTHENTICATORS,
  type Authenticators,
} from '../contracts/authenticator.interface.js';
import { ALLOWED_ROLES, IS_PUBLIC } from './access.decorators.js';
import {
  type AuthenticatedRequest,
  hasRole,
  type Role,
} from './authenticated-user.js';

/** Toda ruta exige un usuario identificado, salvo las públicas. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTHENTICATORS) private readonly authenticators: Authenticators,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & AuthenticatedRequest>();
    const user = await this.authenticators.authenticate(request);
    if (!user) throw new UnauthorizedException('Debes iniciar sesión.');

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(
      ALLOWED_ROLES,
      targets,
    );
    if (allowed && !allowed.some((role) => hasRole(user, role))) {
      throw new ForbiddenException('No tienes permiso para esta acción.');
    }

    request.user = user;
    return true;
  }
}
