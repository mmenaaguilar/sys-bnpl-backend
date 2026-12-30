import type { LinkedIdentity } from '../domain/account/identity.model.js';
import type { AccountRole } from '../domain/account/account.model.js';
import type { Account } from '../domain/account/account.js';

export const ACCOUNT_REPOSITORY = Symbol('AccountRepository');

export interface AccountRepository {
  save(account: Account): Promise<void>;
  findById(id: string): Promise<Account | undefined>;
  findByEmail(email: string): Promise<Account | undefined>;
  findByIdentity(identity: LinkedIdentity): Promise<Account | undefined>;
  findByDni(dni: string): Promise<Account | undefined>;
  findByRole(role: AccountRole): Promise<Account[]>;
}
