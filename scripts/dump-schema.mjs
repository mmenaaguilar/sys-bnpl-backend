import { mkdirSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { migrate } from '../dist/infrastructure/adapters/postgres/migrations.js';
import { dumpSchema, startTestDatabase, TEST_URL } from './test-database.mjs';

const DATABASE = 'schema_dump';
const MODULES = [
  'auth',
  'merchants',
  'risk',
  'credits',
  'payments',
  'accounting',
];

startTestDatabase();
const admin = new pg.Client({ connectionString: TEST_URL });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${DATABASE}`);
await admin.end();

await migrate(new URL(DATABASE, TEST_URL).href);
mkdirSync('database/schema', { recursive: true });
for (const name of MODULES) {
  writeFileSync(`database/schema/${name}.sql`, dumpSchema(DATABASE, name));
}
console.log('Estructura actualizada en database/schema.');
