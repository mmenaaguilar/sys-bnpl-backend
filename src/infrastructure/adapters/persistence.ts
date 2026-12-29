import type { InjectionToken, Provider } from '@nestjs/common';
import { environment } from '../../config/environment.js';
import { MemoryUnitOfWork } from './memory.unit-of-work.js';
import { assertMigrated } from './postgres/migrations.js';
import { PostgresDatabase } from './postgres/postgres.database.js';

/** Abre PostgreSQL si está configurado; si no, `null` y se guarda en memoria. */
export async function openDatabase(): Promise<PostgresDatabase | null> {
  const { databaseUrl } = environment;
  if (databaseUrl) {
    await assertMigrated(databaseUrl);
    return new PostgresDatabase(databaseUrl);
  }
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? '')) {
    throw new Error('Falta DATABASE_URL: en memoria los datos se perderían.');
  }
  return null;
}

/** Repositorio que guarda en PostgreSQL o en memoria, según la configuración. */
export function persisted<Memory, Postgres>(
  provide: InjectionToken,
  MemoryRepository: new (unitOfWork: MemoryUnitOfWork) => Memory,
  PostgresRepository: new (database: PostgresDatabase) => Postgres,
): Provider {
  return {
    provide,
    inject: [PostgresDatabase, MemoryUnitOfWork],
    useFactory: (
      database: PostgresDatabase | null,
      unitOfWork: MemoryUnitOfWork,
    ) =>
      database
        ? new PostgresRepository(database)
        : new MemoryRepository(unitOfWork),
  };
}
