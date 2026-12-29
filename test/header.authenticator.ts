import type { INestApplication } from '@nestjs/common';
import {
  type Role,
  ROLES,
} from '../src/infrastructure/auth/authenticated-user.js';
import {
  AUTHENTICATORS,
  type Authenticators,
} from '../src/infrastructure/contracts/authenticator.interface.js';

/**
 * Permite que una prueba elija al usuario con `x-user-id` y `x-user-role`, sin
 * pasar por el inicio de sesión. Solo existe en las pruebas.
 */
export function allowUserHeaders(app: INestApplication): void {
  app.get<Authenticators>(AUTHENTICATORS).register({
    authenticate: async (request) => {
      const id = request.header('x-user-id');
      const role = (request.header('x-user-role') ?? 'customer') as Role;
      return id && ROLES.includes(role) ? { id, role } : undefined;
    },
  });
}
