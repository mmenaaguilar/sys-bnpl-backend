import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { setupEnv } from '../scripts/setup-env.mjs';

describe('setupEnv', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'env-'));
    copyFileSync('.env.example', join(folder, '.env.example'));
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  it('crea el .env con claves nuevas y luego no lo toca', () => {
    const read = () => readFileSync(join(folder, '.env'), 'utf8');

    expect(setupEnv(folder)).toBe(true);
    const created = read();
    const values = parseEnv(created);
    expect(values.ENCRYPTION_KEY).toMatch(/^[0-9a-f]{64}$/);
    expect(values.POSTGRES_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(values.DATABASE_URL).toBe(
      `postgresql://sys_bnpl:${values.POSTGRES_PASSWORD}@localhost:5434/sys_bnpl`,
    );
    expect(values.STRIPE_SECRET_KEY).toBe('');

    expect(setupEnv(folder)).toBe(false);
    expect(read()).toBe(created);
  });
});
