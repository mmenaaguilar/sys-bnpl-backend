import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ALLOWED_ROLES, IS_PUBLIC } from './access.decorators.js';
import {
  type AuthenticatedRequest,
  type AuthenticatedUser,
  type Role,
  ROLES,
} from './authenticated-user.js';

const SAFE_ENVIRONMENTS = ['development', 'test'];
const VALID_ID = /^[\w-]{1,64}$/;

/**
 * Guard provisional: confía en las cabeceras `x-user-id` y `x-user-role`, que
 * cualquiera puede inventar. Impide arrancar si NODE_ENV no es seguro.
 */
@Injectable()
export class DevelopmentAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {
    if (!SAFE_ENVIRONMENTS.includes(process.env.NODE_ENV ?? '')) {
      throw new Error(
        'El acceso provisional por cabecera solo funciona con NODE_ENV=development o test. Copia .env.example como .env para desarrollar.',
      );
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & AuthenticatedRequest>();
    const user = this.readUser(request);

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(
      ALLOWED_ROLES,
      targets,
    );
    if (allowed && !allowed.includes(user.role)) {
      throw new ForbiddenException('No tienes permiso para esta acción.');
    }

    request.user = user;
    return true;
  }

  private readUser(request: Request): AuthenticatedUser {
    const id = request.header('x-user-id') ?? '';
    const requestedRole = request.header('x-user-role') ?? 'customer';
    const role = ROLES.find((candidate) => candidate === requestedRole);
    if (!VALID_ID.test(id) || !role) {
      throw new UnauthorizedException('Debes iniciar sesión.');
    }
    return { id, role };
  }
}
