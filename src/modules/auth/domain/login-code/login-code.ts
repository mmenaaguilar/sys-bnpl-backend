import { TooManyLoginCodesError } from './login-code.errors.js';
import type { LoginCodeData, LoginCodeRules } from './login-code.model.js';

const MINUTE_MS = 60_000;

/** El código vigente de un correo. Uno nuevo reemplaza al anterior. */
export class LoginCode {
  private constructor(private data: LoginCodeData) {}

  static for(email: string): LoginCode {
    return new LoginCode({
      email,
      expiresAt: new Date(0),
      attempts: 0,
      sentAt: [],
    });
  }

  /** Recupera un código guardado. */
  static restore(data: LoginCodeData): LoginCode {
    return new LoginCode(data);
  }

  get email(): string {
    return this.data.email;
  }

  issue(hash: string, now: Date, rules: LoginCodeRules): void {
    const windowStart = now.getTime() - rules.sendWindowMinutes * MINUTE_MS;
    const recent = this.data.sentAt.filter(
      (date) => date.getTime() > windowStart,
    );
    if (recent.length >= rules.maxSends) throw new TooManyLoginCodesError();
    this.data = {
      email: this.email,
      hash,
      expiresAt: new Date(now.getTime() + rules.validMinutes * MINUTE_MS),
      attempts: 0,
      sentAt: [...recent, now],
    };
  }

  /**
   * Cuenta un intento y devuelve el hash con el que comparar, o `undefined` si
   * el código ya no sirve.
   */
  startAttempt(
    now: Date,
    { maxAttempts }: Pick<LoginCodeRules, 'maxAttempts'>,
  ): string | undefined {
    const { hash, attempts, expiresAt } = this.data;
    if (!hash || now >= expiresAt || attempts >= maxAttempts) return undefined;
    this.data = { ...this.data, attempts: attempts + 1 };
    return hash;
  }

  /** Devuelve `false` si ese código ya se usó o fue reemplazado. */
  use(hash: string): boolean {
    if (this.data.hash !== hash) return false;
    this.data = { ...this.data, hash: undefined };
    return true;
  }

  toData(): LoginCodeData {
    return this.data;
  }
}
