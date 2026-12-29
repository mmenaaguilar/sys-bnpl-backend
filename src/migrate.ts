import { environment } from './config/environment.js';
import { migrate } from './infrastructure/adapters/postgres/migrations.js';

const { databaseUrl } = environment;
if (!databaseUrl) throw new Error('Falta DATABASE_URL en .env.');

const applied = await migrate(databaseUrl);
console.log(
  applied.length > 0
    ? `Migraciones aplicadas: ${applied.join(', ')}`
    : 'La base de datos ya estaba al día.',
);
