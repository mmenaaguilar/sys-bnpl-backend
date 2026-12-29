/** Acceso abierto en un navegador. */
export interface Session {
  /** Hash del valor que guarda la cookie. */
  readonly tokenHash: string;
  readonly accountId: string;
  readonly openedAt: Date;
  readonly expiresAt: Date;
}
