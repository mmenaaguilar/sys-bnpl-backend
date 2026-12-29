import { execFileSync } from 'node:child_process';

const COMPOSE = ['compose', '--profile', 'test'];

/** Base desechable: vive en memoria y solo se usa en las pruebas. */
export const TEST_URL = 'postgresql://postgres@127.0.0.1:5433/postgres';

const docker = (args, options) =>
  execFileSync('docker', [...COMPOSE, ...args], {
    encoding: 'utf8',
    ...options,
  });

export function startTestDatabase() {
  try {
    docker(['up', '--detach', '--wait', 'postgres-test'], { stdio: 'pipe' });
  } catch (error) {
    throw new Error(
      `No se pudo iniciar la base de pruebas. ¿Está abierto Docker Desktop?\n${error.stderr}`,
      { cause: error },
    );
  }
}

/** Estructura de un esquema, sin líneas que cambian en cada copia. */
export function dumpSchema(database, schema) {
  const dump = docker(
    [
      'exec',
      '-T',
      'postgres-test',
      'pg_dump',
      '--username=postgres',
      '--schema-only',
      '--no-owner',
      '--no-privileges',
      `--schema=${schema}`,
      database,
    ],
    { stdio: 'pipe' },
  );
  const lines = dump
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(
      (line) => !/^(--|\\|SET |SELECT pg_catalog\.set_config)/.test(line),
    );
  return `${lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}
