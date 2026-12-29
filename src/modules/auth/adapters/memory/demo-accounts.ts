import type { AccountData } from '../../domain/account/account.model.js';

const PEOPLE = [
  { id: 'ana', name: 'Ana Quispe', dni: '40000001' },
  { id: 'luis', name: 'Luis Rojas', dni: '40000002' },
  { id: 'rosa', name: 'Rosa Medina', dni: '40000003' },
];

/** Clientes ficticios. Solo existen con NODE_ENV=development. */
export function readDemoAccounts(): AccountData[] {
  if (process.env.NODE_ENV !== 'development') return [];
  return PEOPLE.map(({ id, ...profile }) => ({
    id,
    email: `${id}@example.com`,
    role: 'customer',
    createdAt: new Date(0),
    profile,
  }));
}
