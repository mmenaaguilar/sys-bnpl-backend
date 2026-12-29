import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { Injectable } from '@nestjs/common';
import type { SecretHasher } from '../../contracts/secret-hasher.interface.js';

const scrypt = promisify<string, Buffer, number, Buffer>(scryptCallback);
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

/** Guarda `sal:clave`, así dos secretos iguales no se parecen. */
@Injectable()
export class ScryptHasher implements SecretHasher {
  async hash(secret: string): Promise<string> {
    const salt = randomBytes(SALT_LENGTH);
    const key = await scrypt(secret, salt, KEY_LENGTH);
    return `${salt.toString('hex')}:${key.toString('hex')}`;
  }

  async matches(secret: string, hash: string): Promise<boolean> {
    const [salt = '', key = ''] = hash.split(':');
    const expected = Buffer.from(key, 'hex');
    const received = await scrypt(secret, Buffer.from(salt, 'hex'), KEY_LENGTH);
    return (
      expected.length === KEY_LENGTH && timingSafeEqual(received, expected)
    );
  }
}
