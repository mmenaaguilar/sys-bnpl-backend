import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { TeamRepository } from '../../contracts/team-repository.interface.js';
import { Invitation } from '../../domain/team/invitation.js';
import type {
  Collaborator,
  InvitationData,
} from '../../domain/team/team.model.js';

@Injectable()
export class TeamMemoryRepository implements TeamRepository {
  private collaborators: readonly Collaborator[] = [];
  private invitations: readonly InvitationData[] = [];

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async addCollaborator(collaborator: Collaborator): Promise<void> {
    this.setCollaborators([...this.collaborators, collaborator]);
  }

  async removeCollaborator(
    merchantId: string,
    accountId: string,
  ): Promise<void> {
    this.setCollaborators(
      this.collaborators.filter(
        (item) =>
          item.merchantId !== merchantId || item.accountId !== accountId,
      ),
    );
  }

  async isCollaborator(
    merchantId: string,
    accountId: string,
  ): Promise<boolean> {
    return (await this.findMerchantIds(accountId)).includes(merchantId);
  }

  async findCollaborators(merchantId: string): Promise<Collaborator[]> {
    return this.collaborators.filter((item) => item.merchantId === merchantId);
  }

  async findMerchantIds(accountId: string): Promise<string[]> {
    return this.collaborators
      .filter((item) => item.accountId === accountId)
      .map(({ merchantId }) => merchantId);
  }

  async addInvitation(invitation: Invitation): Promise<void> {
    this.setInvitations([...this.invitations, invitation.toData()]);
  }

  async deleteInvitation(id: string): Promise<void> {
    this.setInvitations(this.invitations.filter((item) => item.id !== id));
  }

  async findInvitation(id: string): Promise<Invitation | undefined> {
    const data = this.invitations.find((item) => item.id === id);
    return data && Invitation.restore(data);
  }

  async findInvitations(merchantId: string): Promise<Invitation[]> {
    return this.invitations
      .filter((item) => item.merchantId === merchantId)
      .map((data) => Invitation.restore(data));
  }

  private setCollaborators(next: readonly Collaborator[]): void {
    const previous = this.collaborators;
    this.unitOfWork.onRollback(() => (this.collaborators = previous));
    this.collaborators = next;
  }

  private setInvitations(next: readonly InvitationData[]): void {
    const previous = this.invitations;
    this.unitOfWork.onRollback(() => (this.invitations = previous));
    this.invitations = next;
  }
}
