import { TooManyPasswordAttemptsError } from './password-attempts.errors.js';
import type {
  PasswordAttemptsData,
  PasswordAttemptsRules,
} from './password-attempts.model.js';

/** Intentos recientes con contraseña en un correo, tenga o no cuenta. */
export class PasswordAttempts {
  private constructor(private data: PasswordAttemptsData) {}

  static for(email: string): PasswordAttempts {
    return new PasswordAttempts({ email, dates: [] });
  }

  /** Recupera unos intentos guardados. */
  static restore(data: PasswordAttemptsData): PasswordAttempts {
    return new PasswordAttempts(data);
  }

  get email(): string {
    return this.data.email;
  }

  start(now: Date, rules: PasswordAttemptsRules): void {
    const windowStart = now.getTime() - rules.windowMinutes * 60_000;
    const recent = this.data.dates.filter(
      (date) => date.getTime() > windowStart,
    );
    if (recent.length >= rules.maxAttempts) {
      throw new TooManyPasswordAttemptsError();
    }
    this.data = { email: this.email, dates: [...recent, now] };
  }

  /** Tras un acierto se empieza a contar de nuevo. */
  clear(): void {
    this.data = { email: this.email, dates: [] };
  }

  toData(): PasswordAttemptsData {
    return this.data;
  }
}
