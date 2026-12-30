import {
  InvalidEmailError,
  InvalidProfileError,
  ProfileAlreadyCompletedError,
  UnconfirmedIdentityError,
  WeakPasswordError,
} from './account.errors.js';
import type {
  AccountData,
  AccountRole,
  AccountSummary,
  NewAccount,
  PasswordRules,
  Profile,
} from './account.model.js';
import type { ExternalIdentity } from './identity.model.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DNI = /^\d{8}$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 100;

/** Una persona que usa sys-bnpl, sin importar cómo entra. */
export class Account {
  private constructor(private data: AccountData) {}

  static create(account: NewAccount): Account {
    return new Account({
      ...account,
      email: Account.normalizeEmail(account.email),
    });
  }

  /** Recupera una cuenta guardada. */
  static restore(data: AccountData): Account {
    return new Account(data);
  }

  /** Así `Ana@Example.com` y `ana@example.com` son la misma cuenta. */
  static normalizeEmail(email: string): string {
    const normalized = email.trim().toLowerCase();
    if (normalized.length > MAX_EMAIL_LENGTH || !EMAIL.test(normalized)) {
      throw new InvalidEmailError();
    }
    return normalized;
  }

  get id(): string {
    return this.data.id;
  }

  /** El DNI no se puede cambiar después: identifica al deudor. */
  completeProfile({ name, dni }: Profile): void {
    if (this.data.profile) throw new ProfileAlreadyCompletedError();
    const cleanName = name.trim().replace(/\s+/g, ' ');
    if (!cleanName || cleanName.length > MAX_NAME_LENGTH) {
      throw new InvalidProfileError('Escribe tu nombre completo.');
    }
    if (!DNI.test(dni.trim())) {
      throw new InvalidProfileError('El DNI tiene 8 números.');
    }
    this.data = { ...this.data, profile: { name: cleanName, dni: dni.trim() } };
  }

  /** Una frase larga protege más que una palabra corta con símbolos. */
  assertStrongPassword(password: string, rules: PasswordRules): void {
    const { minLength, maxLength } = rules;
    if (password.length < minLength || password.length > maxLength) {
      throw new WeakPasswordError(
        `Usa entre ${minLength} y ${maxLength} caracteres. Puede ser una frase.`,
      );
    }
    const isPredictable =
      new Set(password).size < 5 ||
      password.toLowerCase().includes(this.data.email);
    if (isPredictable) {
      throw new WeakPasswordError('Esa contraseña es fácil de adivinar.');
    }
  }

  get role(): AccountRole {
    return this.data.role;
  }

  changeRole(role: AccountRole): void {
    this.data = { ...this.data, role };
  }

  changePassword(passwordHash: string): void {
    this.data = { ...this.data, passwordHash };
  }

  /** Solo si el correo es suyo. Admite una identidad por servicio. */
  linkIdentity(identity: ExternalIdentity): void {
    const { provider, subject, email, ownsEmail } = identity;
    const { email: ownEmail, identities = [] } = this.data;
    const linked = identities.find((item) => item.provider === provider);
    const isSameEmail = Account.normalizeEmail(email) === ownEmail;
    if (!ownsEmail || !isSameEmail || (linked && linked.subject !== subject)) {
      throw new UnconfirmedIdentityError();
    }
    if (linked) return;
    this.data = {
      ...this.data,
      identities: [...identities, { provider, subject }],
    };
  }

  summary(): AccountSummary {
    const { id, email, role, profile, passwordHash } = this.data;
    const isNewcomer = role !== 'admin' && !profile;
    return {
      id,
      email,
      name: profile?.name,
      role: isNewcomer ? 'newcomer' : role,
      hasPassword: Boolean(passwordHash),
    };
  }

  toData(): AccountData {
    return this.data;
  }
}
