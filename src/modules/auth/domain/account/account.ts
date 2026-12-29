import {
  InvalidEmailError,
  InvalidProfileError,
  ProfileAlreadyCompletedError,
} from './account.errors.js';
import type {
  AccountData,
  AccountSummary,
  NewAccount,
  Profile,
} from './account.model.js';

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

  summary(): AccountSummary {
    const { id, email, role, profile } = this.data;
    const isNewcomer = role === 'customer' && !profile;
    return {
      id,
      email,
      name: profile?.name,
      role: isNewcomer ? 'newcomer' : role,
    };
  }

  toData(): AccountData {
    return this.data;
  }
}
