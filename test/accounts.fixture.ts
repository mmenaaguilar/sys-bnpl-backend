import type { INestApplication } from '@nestjs/common';
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from '../src/modules/auth/contracts/account-repository.interface.js';
import { Account } from '../src/modules/auth/domain/account/account.js';

/** Empresa con un RUC de prueba válido. */
export const company = {
  ruc: '20100070970',
  legalName: 'Café Rosa S.A.C.',
  address: 'Av. Bolognesi 123, Tacna',
  phone: '952000111',
};

/** Crea clientes con sus datos completos. El correo es `<id>@example.com`. */
export async function addAccounts(
  app: INestApplication,
  people: Readonly<Record<string, string>>,
): Promise<void> {
  const accounts = app.get<AccountRepository>(ACCOUNT_REPOSITORY);
  for (const [id, dni] of Object.entries(people)) {
    const account = Account.create({
      id,
      email: `${id}@example.com`,
      role: 'customer',
      createdAt: new Date(0),
    });
    account.completeProfile({ name: id, dni });
    await accounts.save(account);
  }
}

export const roleOf = async (app: INestApplication, id: string) =>
  (await app.get<AccountRepository>(ACCOUNT_REPOSITORY).findById(id))?.role;
