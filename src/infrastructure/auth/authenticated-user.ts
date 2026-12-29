/** `newcomer` confirmó su correo, pero aún no completa sus datos. */
export const ROLES = ['newcomer', 'customer', 'merchant', 'admin'] as const;

export type Role = (typeof ROLES)[number];

export interface AuthenticatedUser {
  readonly id: string;
  readonly role: Role;
}

/** Petición HTTP a la que el guard ya le puso el usuario verificado. */
export interface AuthenticatedRequest {
  user?: AuthenticatedUser;
}
