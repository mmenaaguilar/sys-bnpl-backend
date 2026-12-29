export const SECRET_HASHER = Symbol('SecretHasher');

/** Protege secretos cortos: probar muchos valores debe ser lento. */
export interface SecretHasher {
  hash(secret: string): Promise<string>;
  matches(secret: string, hash: string): Promise<boolean>;
}
