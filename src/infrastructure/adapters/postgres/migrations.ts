import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

export interface Migration {
  /** Nombre del archivo, como `0001_modules.sql`. */
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

interface AppliedMigration {
  readonly name: string;
  readonly checksum: string;
}

const FILE_NAME = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Evita que dos procesos migren a la vez. */
const LOCK_ID = 7_202_612;

/** Lee las migraciones en orden. Los saltos de línea de Windows no cuentan. */
export function readMigrations(
  folder = join(process.cwd(), 'database', 'migrations'),
): Migration[] {
  const names = readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .toSorted();
  return names.map((name, index) => {
    if (!FILE_NAME.test(name) || Number(name.slice(0, 4)) !== index + 1) {
      throw new Error(`Migración mal numerada o mal nombrada: ${name}`);
    }
    const sql = readFileSync(join(folder, name), 'utf8').replace(/\r\n/g, '\n');
    const checksum = createHash('sha256').update(sql).digest('hex');
    return { name, sql, checksum };
  });
}

/** Devuelve las que faltan. Falla si una ya aplicada cambió o desapareció. */
export function findPending(
  migrations: readonly Migration[],
  applied: readonly AppliedMigration[],
): Migration[] {
  applied.forEach(({ name, checksum }, index) => {
    const migration = migrations[index];
    if (migration?.name !== name) {
      throw new Error(`La base tiene una migración desconocida: ${name}`);
    }
    if (migration.checksum !== checksum) {
      throw new Error(
        `${name} ya se aplicó y su archivo cambió. Restáuralo y crea otra migración.`,
      );
    }
  });
  return migrations.slice(applied.length);
}

/** Aplica cada migración pendiente completa o nada. Devuelve sus nombres. */
export async function migrate(
  connectionString: string,
  migrations = readMigrations(),
): Promise<string[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const pending = findPending(migrations, await readApplied(client));
    for (const migration of pending) await apply(client, migration);
    return pending.map(({ name }) => name);
  } finally {
    await client.end();
  }
}

/** Falla si la base no está al día. */
export async function assertMigrated(
  connectionString: string,
  migrations = readMigrations(),
): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query<{ exists: boolean }>(
      `SELECT to_regclass('public.migrations') IS NOT NULL AS exists`,
    );
    const applied = rows[0]?.exists ? await readApplied(client) : [];
    const pending = findPending(migrations, applied);
    if (pending.length > 0) {
      const names = pending.map(({ name }) => name).join(', ');
      throw new Error(
        `Faltan migraciones: ${names}. Ejecuta npm run db:migrate.`,
      );
    }
  } finally {
    await client.end();
  }
}

async function readApplied(client: pg.Client): Promise<AppliedMigration[]> {
  const { rows } = await client.query<AppliedMigration>(
    'SELECT name, checksum FROM public.migrations ORDER BY name',
  );
  return rows;
}

async function apply(client: pg.Client, migration: Migration): Promise<void> {
  const { name, sql, checksum } = migration;
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query(
      'INSERT INTO public.migrations (name, checksum) VALUES ($1, $2)',
      [name, checksum],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw new Error(`Falló ${name}; no se aplicó nada de ella.`, {
      cause: error,
    });
  }
}
