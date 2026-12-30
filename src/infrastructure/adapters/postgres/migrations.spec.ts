import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readMigrations } from './migrations.js';

describe('readMigrations', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'migrations-'));
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  it('las del proyecto están bien numeradas', () => {
    expect(readMigrations().length).toBeGreaterThan(0);
  });

  it('el tipo de salto de línea no cambia su huella', () => {
    writeFileSync(join(folder, '0001_a.sql'), 'SELECT 1;\nSELECT 2;');
    const [unix] = readMigrations(folder);
    writeFileSync(join(folder, '0001_a.sql'), 'SELECT 1;\r\nSELECT 2;');

    expect(readMigrations(folder)).toEqual([unix]);
  });

  it.each(['0002_a.sql', '1_a.sql', '0001-a.sql'])(
    'rechaza el nombre %s',
    (name) => {
      writeFileSync(join(folder, name), 'SELECT 1');

      expect(() => readMigrations(folder)).toThrow(name);
    },
  );
});
