import { SecretCipher } from './secret-cipher.js';

describe('SecretCipher', () => {
  const cipher = new SecretCipher('ab'.repeat(32));

  it('recupera el texto y nunca lo cifra igual dos veces', () => {
    const [first, second] = [
      cipher.encrypt('clave ñ', 'store-1'),
      cipher.encrypt('clave ñ', 'store-1'),
    ];

    expect(first).not.toBe(second);
    expect(first).not.toContain('clave');
    expect(cipher.decrypt(first, 'store-1')).toBe('clave ñ');
  });

  it('rechaza un texto alterado, de otro registro o de otra clave', () => {
    const value = cipher.encrypt('clave', 'store-1');
    const parts = value.split('.');
    const altered = [...parts.slice(0, 3), 'AAAAAAA'].join('.');

    expect(() => cipher.decrypt(altered, 'store-1')).toThrow();
    expect(() => cipher.decrypt(value, 'store-2')).toThrow();
    expect(() =>
      new SecretCipher('cd'.repeat(32)).decrypt(value, 'store-1'),
    ).toThrow();
  });

  it('exige una clave de 32 bytes', () => {
    expect(() => new SecretCipher('corta')).toThrow('ENCRYPTION_KEY');
  });
});
