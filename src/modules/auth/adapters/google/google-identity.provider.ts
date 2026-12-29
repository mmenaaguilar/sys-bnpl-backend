import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type {
  IdentityProvider,
  SignInChallenge,
} from '../../contracts/identity-provider.interface.js';
import type { ExternalIdentity } from '../../domain/account/identity.model.js';

const AUTHORIZATION_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const TIMEOUT_MS = 10_000;

export interface GoogleOptions {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly now: () => Date;
  readonly fetch?: typeof fetch;
}

interface GoogleClaims {
  readonly iss?: unknown;
  readonly aud?: unknown;
  readonly exp?: unknown;
  readonly nonce?: unknown;
  readonly sub?: unknown;
  readonly email?: unknown;
  readonly email_verified?: unknown;
  /** Organización que administra la cuenta. */
  readonly hd?: unknown;
}

/** Inicio de sesión con Google mediante OpenID Connect. */
export class GoogleIdentityProvider implements IdentityProvider {
  private readonly logger = new Logger(GoogleIdentityProvider.name);

  constructor(private readonly options: GoogleOptions) {}

  authorizationUrl({ state, nonce, codeVerifier }: SignInChallenge): string {
    const search = new URLSearchParams({
      client_id: this.options.clientId,
      redirect_uri: this.options.redirectUri,
      response_type: 'code',
      scope: 'openid email',
      prompt: 'select_account',
      state,
      nonce,
      code_challenge: createHash('sha256')
        .update(codeVerifier)
        .digest('base64url'),
      code_challenge_method: 'S256',
    });
    return `${AUTHORIZATION_URL}?${search}`;
  }

  async identify(
    code: string,
    challenge: SignInChallenge,
  ): Promise<ExternalIdentity | undefined> {
    const token = await this.requestIdToken(code, challenge.codeVerifier);
    const claims = token ? this.readClaims(token) : undefined;
    return claims && this.isMeantForUs(claims, challenge.nonce)
      ? this.toIdentity(claims)
      : undefined;
  }

  private async requestIdToken(
    code: string,
    codeVerifier: string,
  ): Promise<string | undefined> {
    const { clientId, clientSecret, redirectUri } = this.options;
    try {
      const response = await (this.options.fetch ?? fetch)(TOKEN_URL, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          code_verifier: codeVerifier,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        this.logger.warn(`Google respondió ${response.status}`);
        return undefined;
      }
      const { id_token: token } = (await response.json()) as {
        id_token?: unknown;
      };
      return typeof token === 'string' ? token : undefined;
    } catch {
      this.logger.warn('Google no respondió');
      return undefined;
    }
  }

  /**
   * El token llega directo de Google por HTTPS, así que su firma no hace falta
   * comprobarla.
   */
  private readClaims(token: string): GoogleClaims | undefined {
    try {
      const payload = Buffer.from(token.split('.')[1] ?? '', 'base64url');
      const claims: unknown = JSON.parse(payload.toString());
      return claims && typeof claims === 'object' ? claims : undefined;
    } catch {
      return undefined;
    }
  }

  private isMeantForUs(claims: GoogleClaims, nonce: string): boolean {
    return (
      ISSUERS.includes(String(claims.iss)) &&
      claims.aud === this.options.clientId &&
      claims.nonce === nonce &&
      Number(claims.exp) * 1000 > this.options.now().getTime()
    );
  }

  /**
   * Google solo responde por los correos de Gmail y de las organizaciones que
   * administra. Los demás pudieron cambiar de dueño.
   */
  private toIdentity(claims: GoogleClaims): ExternalIdentity | undefined {
    const { sub, email, email_verified: isVerified, hd } = claims;
    if (typeof sub !== 'string' || typeof email !== 'string') return undefined;
    const isManaged = email.toLowerCase().endsWith('@gmail.com') || Boolean(hd);
    return {
      provider: 'google',
      subject: sub,
      email,
      ownsEmail: String(isVerified) === 'true' && isManaged,
    };
  }
}
