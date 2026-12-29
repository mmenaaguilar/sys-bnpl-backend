import { readFileSync } from 'node:fs';

describe('.env.example', () => {
  it('nombra las claves pero nunca trae su valor', () => {
    const filled = readFileSync('.env.example', 'utf8')
      .split(/\r?\n/)
      .filter((line) => /^\w*(KEY|SECRET|TOKEN|CLIENT_ID)\w*=./.test(line))
      .map((line) => line.split('=')[0]);

    expect(filled).toEqual([]);
  });
});
