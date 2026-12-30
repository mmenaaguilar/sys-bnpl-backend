import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { LinkedIdentity } from '../../domain/account/identity.model.js';
import type { AccountRepository } from '../../contracts/account-repository.interface.js';
import { Account } from '../../domain/account/account.js';
import type {
  AccountData,
  AccountRole,
} from '../../domain/account/account.model.js';
import { readDemoAccounts } from '../demo-accounts.js';

@Injectable()
export class AccountMemoryRepository implements AccountRepository {
  private readonly accounts = new Map<string, AccountData>(
    readDemoAccounts().map((account) => [account.id, account]),
  );

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(account: Account): Promise<void> {
    const { id } = account;
    const previous = this.accounts.get(id);
    this.unitOfWork.onRollback(() => {
      if (previous) this.accounts.set(id, previous);
      else this.accounts.delete(id);
    });
    this.accounts.set(id, account.toData());
  }

  async findById(id: string): Promise<Account | undefined> {
    const data = this.accounts.get(id);
    return data && Account.restore(data);
  }

  async findByEmail(email: string): Promise<Account | undefined> {
    return this.findWhere((account) => account.email === email);
  }

  async findByIdentity({
    provider,
    subject,
  }: LinkedIdentity): Promise<Account | undefined> {
    return this.findWhere(({ identities = [] }) =>
      identities.some(
        (item) => item.provider === provider && item.subject === subject,
      ),
    );
  }

  async findByDni(dni: string): Promise<Account | undefined> {
    return this.findWhere(({ profile }) => profile?.dni === dni);
  }

  async findByRole(role: AccountRole): Promise<Account[]> {
    return [...this.accounts.values()]
      .filter((account) => account.role === role)
      .map((account) => Account.restore(account));
  }

  private findWhere(
    matches: (data: AccountData) => boolean,
  ): Account | undefined {
    const data = [...this.accounts.values()].find(matches);
    return data && Account.restore(data);
  }
}
