import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import type { PasswordAttemptsRepository } from '../../contracts/password-attempts-repository.interface.js';
import { PasswordAttempts } from '../../domain/password-attempts/password-attempts.js';

export class PasswordAttemptsPostgresRepository implements PasswordAttemptsRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async save(attempts: PasswordAttempts): Promise<void> {
    const { email, dates } = attempts.toData();
    await this.database.query(
      `INSERT INTO auth.password_attempts (email, dates) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET dates = excluded.dates`,
      [email, dates],
    );
  }

  async findByEmail(email: string): Promise<PasswordAttempts | undefined> {
    const [row] = await this.database.query<{ dates: Date[] }>(
      'SELECT dates FROM auth.password_attempts WHERE email = $1',
      [email],
    );
    return row && PasswordAttempts.restore({ email, dates: row.dates });
  }

  async deleteUnusedSince(date: Date): Promise<void> {
    await this.database.query(
      `DELETE FROM auth.password_attempts WHERE $1::timestamptz >= ALL (dates)`,
      [date],
    );
  }
}
