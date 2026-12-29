import { readdirSync, readFileSync } from 'node:fs';
import { dumpSchema } from '../../scripts/test-database.mjs';

describe('database/schema', () => {
  const files = readdirSync('database/schema');

  it.each(files)('%s coincide con las migraciones', (file) => {
    const saved = readFileSync(`database/schema/${file}`, 'utf8');

    expect(saved.replace(/\r\n/g, '\n')).toBe(
      dumpSchema('test_template', file.replace('.sql', '')),
    );
  });

  it('tiene un archivo por módulo', () => {
    expect(files.map((file) => file.replace('.sql', ''))).toEqual(
      readdirSync('src/modules').toSorted(),
    );
  });
});
