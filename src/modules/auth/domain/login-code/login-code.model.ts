export interface LoginCodeRules {
  readonly validMinutes: number;
  /** Intentos permitidos con el mismo código. */
  readonly maxAttempts: number;
  /** Códigos que se envían a un correo dentro de la ventana. */
  readonly maxSends: number;
  readonly sendWindowMinutes: number;
}

export interface LoginCodeData {
  readonly email: string;
  /** Falta si ya se usó. */
  readonly hash?: string;
  readonly expiresAt: Date;
  readonly attempts: number;
  readonly sentAt: readonly Date[];
}
