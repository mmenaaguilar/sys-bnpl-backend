import type { Account } from '../domain/account/account.js';

export const ACCOUNT_REPOSITORY = Symbol('AccountRepository');

export interface AccountRepository {
  save(account: Account): Promise<void>;
  findById(id: string): Promise<Account | undefined>;
  findByEmail(email: string): Promise<Account | undefined>;
  findByGoogle(subject: string): Promise<Account | undefined>;
  findByDni(dni: string): Promise<Account | undefined>;
}
