import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import { AuthService } from '../auth/index.js';
import {
  TEAM_REPOSITORY,
  type TeamRepository,
} from './contracts/team-repository.interface.js';
import { MerchantNotFoundError } from './domain/merchant/merchant.errors.js';
import { Invitation } from './domain/team/invitation.js';
import {
  AlreadyInTeamError,
  InvitationNotFoundError,
  TeamFullError,
} from './domain/team/team.errors.js';
import type { InvitationData } from './domain/team/team.model.js';
import { MerchantAccountsService } from './merchant-accounts.service.js';

const { maxCollaborators, invitationDays } = businessRules.merchant;

export interface TeamMember {
  readonly accountId: string;
  readonly email: string;
  readonly name?: string;
  readonly addedAt: Date;
}

export interface Team {
  readonly collaborators: readonly TeamMember[];
  readonly invitations: readonly InvitationData[];
}

/** Personas que ayudan al dueño a manejar su tienda. */
@Injectable()
export class MerchantTeamService {
  constructor(
    private readonly accounts: MerchantAccountsService,
    private readonly auth: AuthService,
    @Inject(TEAM_REPOSITORY) private readonly team: TeamRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(ownerId: string, merchantId: string): Promise<Team> {
    await this.accounts.findOwned(ownerId, merchantId);
    const now = this.clock.now();
    const invitations = await this.team.findInvitations(merchantId);
    return {
      collaborators: await this.findMembers(merchantId),
      invitations: invitations
        .filter((invitation) => !invitation.isExpired(now))
        .map((invitation) => invitation.toData()),
    };
  }

  /** Invitar otra vez el mismo correo reemplaza la invitación anterior. */
  invite(
    ownerId: string,
    merchantId: string,
    email: string,
  ): Promise<InvitationData> {
    const now = this.clock.now();
    const invitation = Invitation.create(
      {
        id: randomUUID(),
        merchantId,
        email,
        invitedBy: ownerId,
        createdAt: now,
      },
      invitationDays,
    );
    return this.unitOfWork.run(async () => {
      const merchant = await this.accounts.findOwned(ownerId, merchantId);
      merchant.assertOpen();
      const data = invitation.toData();
      const members = await this.findMembers(merchantId);
      const owner = await this.auth.getAccount(ownerId);
      if ([owner, ...members].some((person) => person?.email === data.email)) {
        throw new AlreadyInTeamError();
      }
      let pending = 0;
      for (const current of await this.team.findInvitations(merchantId)) {
        const { id, email: invited } = current.toData();
        if (current.isExpired(now) || invited === data.email) {
          await this.team.deleteInvitation(id);
        } else pending += 1;
      }
      if (members.length + pending >= maxCollaborators) {
        throw new TeamFullError(maxCollaborators);
      }
      await this.team.addInvitation(invitation);
      return data;
    });
  }

  cancelInvitation(
    ownerId: string,
    merchantId: string,
    invitationId: string,
  ): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.accounts.findOwned(ownerId, merchantId);
      const invitation = await this.team.findInvitation(invitationId);
      if (invitation?.toData().merchantId !== merchantId) {
        throw new InvitationNotFoundError();
      }
      await this.team.deleteInvitation(invitationId);
    });
  }

  /** Lo hace el dueño, o el colaborador que quiere salir. */
  remove(
    requesterId: string,
    merchantId: string,
    accountId: string,
  ): Promise<void> {
    return this.unitOfWork.run(async () => {
      if (requesterId !== accountId) {
        await this.accounts.findOwned(requesterId, merchantId);
      }
      if (!(await this.team.isCollaborator(merchantId, accountId))) {
        throw new MerchantNotFoundError();
      }
      await this.team.removeCollaborator(merchantId, accountId);
      await this.accounts.refreshRole(accountId);
    });
  }

  /** Lo que ve la persona invitada antes de aceptar. */
  async getInvitation(
    accountId: string,
    invitationId: string,
  ): Promise<{ readonly merchantName: string; readonly expiresAt: Date }> {
    const { data, merchant } = await this.findUsable(accountId, invitationId);
    return { merchantName: merchant.name, expiresAt: data.expiresAt };
  }

  accept(
    accountId: string,
    invitationId: string,
  ): Promise<{ readonly merchantId: string }> {
    return this.unitOfWork.run(async () => {
      const { data } = await this.findUsable(accountId, invitationId);
      const { merchantId } = data;
      await this.team.deleteInvitation(invitationId);
      await this.team.addCollaborator({
        merchantId,
        accountId,
        addedAt: this.clock.now(),
      });
      await this.accounts.refreshRole(accountId);
      return { merchantId };
    });
  }

  private async findUsable(accountId: string, invitationId: string) {
    const invitation = await this.team.findInvitation(invitationId);
    const account = await this.auth.getAccount(accountId);
    if (!invitation || !account) throw new InvitationNotFoundError();
    invitation.assertUsableBy(account.email, this.clock.now());
    const data = invitation.toData();
    const merchant = await this.accounts.findOwned(
      data.invitedBy,
      data.merchantId,
    );
    if (merchant.isClosed) throw new InvitationNotFoundError();
    return { data, merchant };
  }

  private async findMembers(merchantId: string): Promise<TeamMember[]> {
    const members: TeamMember[] = [];
    for (const item of await this.team.findCollaborators(merchantId)) {
      const account = await this.auth.getAccount(item.accountId);
      if (!account) continue;
      members.push({
        accountId: item.accountId,
        email: account.email,
        name: account.name,
        addedAt: item.addedAt,
      });
    }
    return members;
  }
}
