import { ScryptHasher } from './scrypt.hasher.js';

describe('ScryptHasher', () => {
  const hasher = new ScryptHasher();

  it('reconoce solo el secreto original y no lo deja a la vista', async () => {
    const hash = await hasher.hash('482913');

    expect(hash).not.toContain('482913');
    expect(await hasher.matches('482913', hash)).toBe(true);
    expect(await hasher.matches('482914', hash)).toBe(false);
    expect(await hasher.matches('482913', '')).toBe(false);
  });

  it('el mismo secreto da hashes distintos', async () => {
    expect(await hasher.hash('482913')).not.toBe(await hasher.hash('482913'));
  });
});
