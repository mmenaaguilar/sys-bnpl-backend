import type { LoginCode } from '../domain/login-code/login-code.js';

export const LOGIN_CODE_REPOSITORY = Symbol('LoginCodeRepository');

export interface LoginCodeRepository {
  save(code: LoginCode): Promise<void>;
  findByEmail(email: string): Promise<LoginCode | undefined>;
  /** Borra los que vencieron hasta una fecha. */
  deleteExpired(until: Date): Promise<void>;
}
