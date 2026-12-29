export type AccountRole = 'customer' | 'admin';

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
}

/** Lo que se muestra de una cuenta. No incluye el DNI. */
export interface AccountSummary {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  /** `newcomer` es un cliente que aún no completa sus datos. */
  readonly role: AccountRole | 'newcomer';
}
