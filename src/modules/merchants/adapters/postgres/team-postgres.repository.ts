import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import type { TeamRepository } from '../../contracts/team-repository.interface.js';
import { Invitation } from '../../domain/team/invitation.js';
import type { Collaborator } from '../../domain/team/team.model.js';

interface CollaboratorRow {
  readonly merchant_id: string;
  readonly account_id: string;
  readonly added_at: Date;
}

interface InvitationRow {
  readonly id: string;
  readonly merchant_id: string;
  readonly email: string;
  readonly invited_by: string;
  readonly created_at: Date;
  readonly expires_at: Date;
}

export class TeamPostgresRepository implements TeamRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async addCollaborator(collaborator: Collaborator): Promise<void> {
    const { merchantId, accountId, addedAt } = collaborator;
    await this.database.query(
      `INSERT INTO merchants.collaborators (merchant_id, account_id, added_at)
       VALUES ($1, $2, $3)`,
      [merchantId, accountId, addedAt],
    );
  }

  async removeCollaborator(
    merchantId: string,
    accountId: string,
  ): Promise<void> {
    await this.database.query(
      `DELETE FROM merchants.collaborators
       WHERE merchant_id = $1 AND account_id = $2`,
      [merchantId, accountId],
    );
  }

  async isCollaborator(
    merchantId: string,
    accountId: string,
  ): Promise<boolean> {
    const rows = await this.database.query(
      `SELECT 1 FROM merchants.collaborators
       WHERE merchant_id = $1 AND account_id = $2`,
      [merchantId, accountId],
    );
    return rows.length > 0;
  }

  async findCollaborators(merchantId: string): Promise<Collaborator[]> {
    const rows = await this.database.query<CollaboratorRow>(
      `SELECT * FROM merchants.collaborators
       WHERE merchant_id = $1 ORDER BY added_at, account_id`,
      [merchantId],
    );
    return rows.map((row) => ({
      merchantId: row.merchant_id,
      accountId: row.account_id,
      addedAt: row.added_at,
    }));
  }

  async findMerchantIds(accountId: string): Promise<string[]> {
    const rows = await this.database.query<CollaboratorRow>(
      `SELECT * FROM merchants.collaborators
       WHERE account_id = $1 ORDER BY added_at, merchant_id`,
      [accountId],
    );
    return rows.map((row) => row.merchant_id);
  }

  async addInvitation(invitation: Invitation): Promise<void> {
    const data = invitation.toData();
    await this.database.query(
      `INSERT INTO merchants.invitations
         (id, merchant_id, email, invited_by, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        data.id,
        data.merchantId,
        data.email,
        data.invitedBy,
        data.createdAt,
        data.expiresAt,
      ],
    );
  }

  async deleteInvitation(id: string): Promise<void> {
    await this.database.query(
      'DELETE FROM merchants.invitations WHERE id = $1',
      [id],
    );
  }

  async findInvitation(id: string): Promise<Invitation | undefined> {
    return (await this.findInvitationsWhere('id = $1', id))[0];
  }

  findInvitations(merchantId: string): Promise<Invitation[]> {
    return this.findInvitationsWhere('merchant_id = $1', merchantId);
  }

  private async findInvitationsWhere(
    condition: string,
    value: string,
  ): Promise<Invitation[]> {
    const rows = await this.database.query<InvitationRow>(
      `SELECT * FROM merchants.invitations
       WHERE ${condition} ORDER BY created_at, id`,
      [value],
    );
    return rows.map((row) =>
      Invitation.restore({
        id: row.id,
        merchantId: row.merchant_id,
        email: row.email,
        invitedBy: row.invited_by,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      }),
    );
  }
}
