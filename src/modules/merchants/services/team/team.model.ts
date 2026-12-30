import type { InvitationData } from '../../domain/team/team.model.js';

export interface TeamMember {
  readonly accountId: string;
  readonly email: string;
  readonly name?: string;
  readonly addedAt: Date;
}

/** Lo que el dueño ve de su equipo. */
export interface Team {
  readonly collaborators: readonly TeamMember[];
  readonly invitations: readonly InvitationData[];
}
