import pg from 'pg';
import { inject } from 'vitest';

const adminUrl = inject('adminUrl');
const name = `test_${process.env.VITEST_POOL_ID}`;
const url = new URL(name, adminUrl).href;

/**
 * Cada archivo empieza con una base recién copiada, y cada prueba, vacía. Los
 * roles se conservan: los crea la migración.
 */
let client: pg.Client;

beforeAll(async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name} TEMPLATE test_template`);
  await admin.end();
  process.env.DATABASE_URL = url;
  process.env.ENCRYPTION_KEY = '0'.repeat(64);
  client = new pg.Client({ connectionString: url });
  await client.connect();
});

beforeEach(async () => {
  const { rows } = await client.query<{ name: string }>(
    `SELECT format('%I.%I', schemaname, tablename) AS name
     FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema', 'public')
       AND tablename <> 'roles'`,
  );
  if (rows.length > 0) {
    await client.query(
      `TRUNCATE ${rows.map((row) => row.name).join(', ')} CASCADE`,
    );
  }
});

afterAll(() => client.end());
