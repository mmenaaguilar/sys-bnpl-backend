import type { Invitation } from '../domain/team/invitation.js';
import type { Collaborator } from '../domain/team/team.model.js';

export const TEAM_REPOSITORY = Symbol('TeamRepository');

export interface TeamRepository {
  addCollaborator(collaborator: Collaborator): Promise<void>;
  removeCollaborator(merchantId: string, accountId: string): Promise<void>;
  isCollaborator(merchantId: string, accountId: string): Promise<boolean>;
  findCollaborators(merchantId: string): Promise<Collaborator[]>;
  /** Los `id` de las tiendas en las que colabora una cuenta. */
  findMerchantIds(accountId: string): Promise<string[]>;
  addInvitation(invitation: Invitation): Promise<void>;
  deleteInvitation(id: string): Promise<void>;
  findInvitation(id: string): Promise<Invitation | undefined>;
  findInvitations(merchantId: string): Promise<Invitation[]>;
}
