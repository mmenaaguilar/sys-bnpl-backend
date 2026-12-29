/** Persona identificada por un servicio externo. */
export interface ExternalIdentity {
  /** Identificador que nunca cambia, a diferencia del correo. */
  readonly subject: string;
  readonly email: string;
  /** El servicio garantiza que hoy el correo es suyo. */
  readonly ownsEmail: boolean;
}
