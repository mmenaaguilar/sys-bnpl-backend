/**
 * `newcomer` confirmó su correo, pero aún no completa sus datos. `merchant` es
 * el servidor de una tienda, no una persona.
 */
export const ROLES = [
  'newcomer',
  'merchant',
  'customer',
  'collaborator',
  'owner',
  'admin',
] as const;

export type Role = (typeof ROLES)[number];

export interface AuthenticatedUser {
  readonly id: string;
  readonly role: Role;
  /** Un administrador sin nombre ni DNI todavía no puede comprar ni vender. */
  readonly needsProfile?: boolean;
}

/** Los roles de las personas, de menos a más permisos. */
const HIERARCHY: readonly Role[] = [
  'customer',
  'collaborator',
  'owner',
  'admin',
];

/** Cada rol puede lo mismo que los anteriores. */
export function hasRole(
  { role, needsProfile }: AuthenticatedUser,
  required: Role,
): boolean {
  if (role === required) return true;
  return (
    !needsProfile &&
    HIERARCHY.includes(required) &&
    HIERARCHY.indexOf(role) > HIERARCHY.indexOf(required)
  );
}

/** Petición HTTP a la que el guard ya le puso el usuario verificado. */
export interface AuthenticatedRequest {
  user?: AuthenticatedUser;
}
