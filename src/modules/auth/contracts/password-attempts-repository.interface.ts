import type { PasswordAttempts } from '../domain/password-attempts/password-attempts.js';

export const PASSWORD_ATTEMPTS_REPOSITORY = Symbol(
  'PasswordAttemptsRepository',
);

export interface PasswordAttemptsRepository {
  save(attempts: PasswordAttempts): Promise<void>;
  findByEmail(email: string): Promise<PasswordAttempts | undefined>;
  /** Borra los registros sin ningún intento después de una fecha. */
  deleteUnusedSince(date: Date): Promise<void>;
}
