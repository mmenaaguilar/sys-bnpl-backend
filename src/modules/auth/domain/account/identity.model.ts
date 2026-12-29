/** Cuenta de un servicio externo con la que alguien puede entrar. */
export interface LinkedIdentity {
  /** Código del servicio. */
  readonly provider: string;
  /** Identificador que nunca cambia, a diferencia del correo. */
  readonly subject: string;
}

/** Persona identificada por un servicio externo. */
export interface ExternalIdentity extends LinkedIdentity {
  readonly email: string;
  /** El servicio garantiza que hoy el correo es suyo. */
  readonly ownsEmail: boolean;
}
