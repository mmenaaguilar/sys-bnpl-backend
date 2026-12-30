import type { LinkedIdentity } from './identity.model.js';

/** Cada rol incluye los permisos de los anteriores. */
export type AccountRole = 'customer' | 'collaborator' | 'owner' | 'admin';

export interface Profile {
  readonly name: string;
  readonly dni: string;
}

export interface NewAccount {
  readonly id: string;
  readonly email: string;
  readonly role: AccountRole;
  readonly createdAt: Date;
}

export interface AccountData extends NewAccount {
  readonly profile?: Profile;
  readonly passwordHash?: string;
  /** Servicios externos con los que ya entró. */
  readonly identities?: readonly LinkedIdentity[];
}

export interface PasswordRules {
  readonly minLength: number;
  readonly maxLength: number;
}

/** Lo que se muestra de una cuenta. No incluye el DNI ni el hash. */
export interface AccountSummary {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  /** `newcomer` es un cliente que aún no completa sus datos. */
  readonly role: AccountRole | 'newcomer';
  readonly hasPassword: boolean;
}
