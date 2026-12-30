/** Cuenta que ayuda a manejar una tienda ajena. */
export interface Collaborator {
  readonly merchantId: string;
  readonly accountId: string;
  readonly addedAt: Date;
}

export interface NewInvitation {
  readonly id: string;
  readonly merchantId: string;
  readonly email: string;
  /** Cuenta del dueño que invitó. */
  readonly invitedBy: string;
  readonly createdAt: Date;
}

export interface InvitationData extends NewInvitation {
  readonly expiresAt: Date;
}
