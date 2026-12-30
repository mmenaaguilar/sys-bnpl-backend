import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import type { SessionRepository } from '../../contracts/session-repository.interface.js';
import type { Session } from '../../domain/session/session.model.js';

interface SessionRow {
  readonly account_id: string;
  readonly opened_at: Date;
  readonly expires_at: Date;
}

export class SessionPostgresRepository implements SessionRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async add(session: Session): Promise<void> {
    const { tokenHash, accountId, openedAt, expiresAt } = session;
    await this.database.query(
      `INSERT INTO auth.sessions (token_hash, account_id, opened_at, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [tokenHash, accountId, openedAt, expiresAt],
    );
  }

  async find(tokenHash: string): Promise<Session | undefined> {
    const [row] = await this.database.query<SessionRow>(
      'SELECT * FROM auth.sessions WHERE token_hash = $1',
      [tokenHash],
    );
    return (
      row && {
        tokenHash,
        accountId: row.account_id,
        openedAt: row.opened_at,
        expiresAt: row.expires_at,
      }
    );
  }

  async delete(tokenHash: string): Promise<void> {
    await this.database.query(
      'DELETE FROM auth.sessions WHERE token_hash = $1',
      [tokenHash],
    );
  }

  async deleteOthers(accountId: string, keptTokenHash: string): Promise<void> {
    await this.database.query(
      'DELETE FROM auth.sessions WHERE account_id = $1 AND token_hash <> $2',
      [accountId, keptTokenHash],
    );
  }

  async deleteAll(accountId: string): Promise<void> {
    await this.database.query(
      'DELETE FROM auth.sessions WHERE account_id = $1',
      [accountId],
    );
  }

  async deleteExpired(until: Date): Promise<void> {
    await this.database.query(
      `DELETE FROM auth.sessions WHERE expires_at <= $1`,
      [until],
    );
  }
}
