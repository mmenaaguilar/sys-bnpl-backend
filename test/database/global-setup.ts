import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrate } from '../../src/infrastructure/adapters/postgres/migrations.js';
import { startTestDatabase, TEST_URL } from '../../scripts/test-database.mjs';

declare module 'vitest' {
  interface ProvidedContext {
    adminUrl: string;
  }
}

/** Prepara una plantilla ya migrada; cada proceso de pruebas usa una copia. */
export default async function setup(project: TestProject): Promise<void> {
  startTestDatabase();
  const admin = new pg.Client({ connectionString: TEST_URL });
  await admin.connect();
  const { rows } = await admin.query<{ datname: string }>(
    `SELECT datname FROM pg_database WHERE datname LIKE 'test\\_%'`,
  );
  for (const { datname } of rows) {
    await admin.query(`DROP DATABASE ${datname} WITH (FORCE)`);
  }
  await admin.query('CREATE DATABASE test_template');
  await admin.end();
  await migrate(new URL('test_template', TEST_URL).href);
  project.provide('adminUrl', TEST_URL);
}
