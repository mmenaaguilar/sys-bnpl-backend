import type { PasswordAttempts } from '../domain/password-attempts/password-attempts.js';

export const PASSWORD_ATTEMPTS_REPOSITORY = Symbol(
  'PasswordAttemptsRepository',
);

export interface PasswordAttemptsRepository {
  save(attempts: PasswordAttempts): Promise<void>;
  findByEmail(email: string): Promise<PasswordAttempts | undefined>;
}
