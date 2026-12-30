import {
  InvalidInvitationEmailError,
  InvitationNotFoundError,
} from './team.errors.js';
import type { InvitationData, NewInvitation } from './team.model.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const DAY_MS = 86_400_000;

/** Permite que una persona, y solo ella, colabore en una tienda. */
export class Invitation {
  private constructor(private readonly data: InvitationData) {}

  static create(invitation: NewInvitation, validDays: number): Invitation {
    const email = invitation.email.trim().toLowerCase();
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL.test(email)) {
      throw new InvalidInvitationEmailError();
    }
    const expiresAt = new Date(
      invitation.createdAt.getTime() + validDays * DAY_MS,
    );
    return new Invitation({ ...invitation, email, expiresAt });
  }

  /** Recupera una invitación guardada. */
  static restore(data: InvitationData): Invitation {
    return new Invitation(data);
  }

  toData(): InvitationData {
    return this.data;
  }

  isExpired(now: Date): boolean {
    return now >= this.data.expiresAt;
  }

  /** Tener el enlace no basta: debe entrar con el correo invitado. */
  assertUsableBy(email: string, now: Date): void {
    if (this.isExpired(now) || email !== this.data.email) {
      throw new InvitationNotFoundError();
    }
  }
}
