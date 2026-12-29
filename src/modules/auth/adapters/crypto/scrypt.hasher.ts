import {
  randomBytes,
  scrypt,
  type ScryptOptions,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { SecretHasher } from '../../contracts/secret-hasher.interface.js';

const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

/** Costo recomendado por OWASP: 32 MB de memoria y tres vueltas. */
const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 ** 2 };

const derive = (secret: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(secret, salt, KEY_LENGTH, COST, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });

/** Guarda `sal:clave`, así dos secretos iguales no se parecen. */
@Injectable()
export class ScryptHasher implements SecretHasher {
  async hash(secret: string): Promise<string> {
    const salt = randomBytes(SALT_LENGTH);
    const key = await derive(secret, salt);
    return `${salt.toString('hex')}:${key.toString('hex')}`;
  }

  async matches(secret: string, hash: string): Promise<boolean> {
    const [salt = '', key = ''] = hash.split(':');
    const expected = Buffer.from(key, 'hex');
    const received = await derive(secret, Buffer.from(salt, 'hex'));
    return (
      expected.length === KEY_LENGTH && timingSafeEqual(received, expected)
    );
  }
}
