import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { PasswordAttemptsRepository } from '../../contracts/password-attempts-repository.interface.js';
import type { PasswordAttemptsData } from '../../domain/password-attempts/password-attempts.model.js';
import { PasswordAttempts } from '../../domain/password-attempts/password-attempts.js';

@Injectable()
export class PasswordAttemptsMemoryRepository implements PasswordAttemptsRepository {
  private readonly attempts = new Map<string, PasswordAttemptsData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(attempts: PasswordAttempts): Promise<void> {
    const { email } = attempts;
    const previous = this.attempts.get(email);
    this.unitOfWork.onRollback(() => {
      if (previous) this.attempts.set(email, previous);
      else this.attempts.delete(email);
    });
    this.attempts.set(email, attempts.toData());
  }

  async findByEmail(email: string): Promise<PasswordAttempts | undefined> {
    const data = this.attempts.get(email);
    return data && PasswordAttempts.restore(data);
  }

  async deleteUnusedSince(date: Date): Promise<void> {
    for (const [key, data] of this.attempts) {
      if (!data.dates.every((attempt) => attempt <= date)) continue;
      this.unitOfWork.onRollback(() => this.attempts.set(key, data));
      this.attempts.delete(key);
    }
  }
}
