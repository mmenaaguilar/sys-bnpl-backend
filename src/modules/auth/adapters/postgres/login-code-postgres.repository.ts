import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import { optional } from '../../../../infrastructure/adapters/postgres/rows.js';
import type { LoginCodeRepository } from '../../contracts/login-code-repository.interface.js';
import { LoginCode } from '../../domain/login-code/login-code.js';

interface LoginCodeRow {
  readonly email: string;
  readonly hash: string | null;
  readonly expires_at: Date;
  readonly attempts: number;
  readonly sent_at: Date[];
}

export class LoginCodePostgresRepository implements LoginCodeRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async save(code: LoginCode): Promise<void> {
    const { email, hash, expiresAt, attempts, sentAt } = code.toData();
    await this.database.query(
      `INSERT INTO auth.login_codes (email, hash, expires_at, attempts, sent_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET
         hash = excluded.hash,
         expires_at = excluded.expires_at,
         attempts = excluded.attempts,
         sent_at = excluded.sent_at`,
      [email, hash, expiresAt, attempts, sentAt],
    );
  }

  async findByEmail(email: string): Promise<LoginCode | undefined> {
    const [row] = await this.database.query<LoginCodeRow>(
      'SELECT * FROM auth.login_codes WHERE email = $1',
      [email],
    );
    return (
      row &&
      LoginCode.restore({
        email,
        hash: optional(row.hash),
        expiresAt: row.expires_at,
        attempts: row.attempts,
        sentAt: row.sent_at,
      })
    );
  }

  async deleteExpired(until: Date): Promise<void> {
    await this.database.query(
      `DELETE FROM auth.login_codes WHERE expires_at <= $1`,
      [until],
    );
  }
}
