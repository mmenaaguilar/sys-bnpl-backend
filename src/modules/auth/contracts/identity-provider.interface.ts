import type { ExternalIdentity } from '../domain/account/identity.model.js';

export const IDENTITY_PROVIDER = Symbol('IdentityProvider');

/** Valores al azar que unen la salida hacia el servicio con su regreso. */
export interface SignInChallenge {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
}

/** Servicio externo que confirma quién es una persona, como Google. */
export interface IdentityProvider {
  authorizationUrl(challenge: SignInChallenge): string;
  /** Devuelve `undefined` si no pudo confirmarlo. */
  identify(
    code: string,
    challenge: SignInChallenge,
  ): Promise<ExternalIdentity | undefined>;
}
