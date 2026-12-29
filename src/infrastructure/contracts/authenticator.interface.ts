import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/authenticated-user.js';

export const AUTHENTICATORS = Symbol('Authenticators');

/** Una forma de identificar a quien hace una petición. */
export interface Authenticator {
  /** Devuelve `undefined` si la petición no trae su credencial o no vale. */
  authenticate(request: Request): Promise<AuthenticatedUser | undefined>;
}

/** Cada módulo registra aquí las formas de acceso que conoce. */
export interface Authenticators extends Authenticator {
  register(authenticator: Authenticator): void;
}
