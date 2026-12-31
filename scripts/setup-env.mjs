import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Crea `.env` desde el ejemplo, con claves nuevas para la base y para cifrar.
 * Si ya existe no lo toca: con otras claves no se podrían leer los datos.
 */
export function setupEnv(folder) {
  const path = join(folder, '.env');
  if (existsSync(path)) return false;
  const password = randomBytes(24).toString('hex');
  const values = {
    POSTGRES_PASSWORD: password,
    DATABASE_URL: `postgresql://sys_bnpl:${password}@localhost:5434/sys_bnpl`,
    ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  };
  const example = readFileSync(join(folder, '.env.example'), 'utf8');
  const content = example.replace(
    /^(\w+)=$/gm,
    (line, name) => line + (values[name] ?? ''),
  );
  writeFileSync(path, content, { flag: 'wx', mode: 0o600 });
  return true;
}

if (import.meta.main) {
  const created = setupEnv(process.argv[2] ?? join(import.meta.dirname, '..'));
  console.log(created ? '.env creado, con claves nuevas.' : '.env ya existía.');
}
