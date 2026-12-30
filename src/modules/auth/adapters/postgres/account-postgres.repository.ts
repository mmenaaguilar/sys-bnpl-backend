import type { OnModuleInit } from '@nestjs/common';
import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import { optional } from '../../../../infrastructure/adapters/postgres/rows.js';
import type { AccountRepository } from '../../contracts/account-repository.interface.js';
import { Account } from '../../domain/account/account.js';
import type { AccountRole } from '../../domain/account/account.model.js';
import type { LinkedIdentity } from '../../domain/account/identity.model.js';
import { readDemoAccounts } from '../demo-accounts.js';

interface AccountRow {
  readonly id: string;
  readonly email: string;
  readonly role: AccountRole;
  readonly created_at: Date;
  readonly name: string | null;
  readonly dni: string | null;
  readonly password_hash: string | null;
  readonly identities: LinkedIdentity[];
}

export class AccountPostgresRepository
  implements AccountRepository, OnModuleInit
{
  constructor(private readonly database: PostgresDatabase) {}

  /** Crea los clientes de prueba que falten. */
  async onModuleInit(): Promise<void> {
    for (const data of readDemoAccounts()) {
      await this.database.run(async () => {
        if (await this.findById(data.id)) return;
        await this.save(Account.restore(data));
      });
    }
  }

  async save(account: Account): Promise<void> {
    const { id, email, role, createdAt, profile, passwordHash, identities } =
      account.toData();
    await this.database.run(async () => {
      await this.database.query(
        `INSERT INTO auth.accounts
           (id, email, role, created_at, name, dni, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           role = excluded.role,
           name = excluded.name,
           dni = excluded.dni,
           password_hash = excluded.password_hash`,
        [id, email, role, createdAt, profile?.name, profile?.dni, passwordHash],
      );
      for (const { provider, subject } of identities ?? []) {
        await this.database.query(
          `INSERT INTO auth.identities (provider, subject, account_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (account_id, provider) DO NOTHING`,
          [provider, subject, id],
        );
      }
    });
  }

  async findById(id: string): Promise<Account | undefined> {
    return (await this.findWhere('id = $1', [id]))[0];
  }

  async findByEmail(email: string): Promise<Account | undefined> {
    return (await this.findWhere('email = $1', [email]))[0];
  }

  async findByDni(dni: string): Promise<Account | undefined> {
    return (await this.findWhere('dni = $1', [dni]))[0];
  }

  findByRole(role: AccountRole): Promise<Account[]> {
    return this.findWhere('role = $1', [role]);
  }

  async findByIdentity({
    provider,
    subject,
  }: LinkedIdentity): Promise<Account | undefined> {
    const [account] = await this.findWhere(
      `id = (SELECT account_id FROM auth.identities
             WHERE provider = $1 AND subject = $2)`,
      [provider, subject],
    );
    return account;
  }

  private async findWhere(
    condition: string,
    values: readonly string[],
  ): Promise<Account[]> {
    const rows = await this.database.query<AccountRow>(
      `SELECT *, (
         SELECT coalesce(json_agg(json_build_object(
           'provider', provider, 'subject', subject)), '[]')
         FROM auth.identities WHERE account_id = accounts.id
       ) AS identities
       FROM auth.accounts WHERE ${condition}`,
      values,
    );
    return rows.map(toAccount);
  }
}

function toAccount(row: AccountRow): Account {
  const { id, email, role, name, dni, identities } = row;
  return Account.restore({
    id,
    email,
    role,
    createdAt: row.created_at,
    profile: name !== null && dni !== null ? { name, dni } : undefined,
    passwordHash: optional(row.password_hash),
    identities,
  });
}
