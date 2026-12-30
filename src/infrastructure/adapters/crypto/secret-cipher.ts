import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';

/**
 * Cifra datos que se guardan y que después hay que volver a leer. `owner` ata
 * el texto cifrado a su registro: copiado a otro, no se puede descifrar.
 */
export class SecretCipher {
  private readonly key: Buffer;

  /** `key` son 32 bytes en hexadecimal. */
  constructor(key: string) {
    if (!/^[0-9a-f]{64}$/i.test(key)) {
      throw new Error('ENCRYPTION_KEY debe tener 64 caracteres hexadecimales.');
    }
    this.key = Buffer.from(key, 'hex');
  }

  encrypt(text: string, owner: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    cipher.setAAD(Buffer.from(owner));
    const encrypted = Buffer.concat([cipher.update(text), cipher.final()]);
    return [VERSION, iv, cipher.getAuthTag(), encrypted]
      .map((part) =>
        typeof part === 'string' ? part : part.toString('base64url'),
      )
      .join('.');
  }

  decrypt(value: string, owner: string): string {
    const [version, iv = '', tag = '', encrypted = ''] = value.split('.');
    if (version !== VERSION) throw new Error('Formato cifrado desconocido.');
    const decipher = createDecipheriv(
      ALGORITHM,
      this.key,
      Buffer.from(iv, 'base64url'),
      { authTagLength: 16 },
    );
    decipher.setAAD(Buffer.from(owner));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
