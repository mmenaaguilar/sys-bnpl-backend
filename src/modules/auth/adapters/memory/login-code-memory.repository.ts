import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { LoginCodeRepository } from '../../contracts/login-code-repository.interface.js';
import { LoginCode } from '../../domain/login-code/login-code.js';
import type { LoginCodeData } from '../../domain/login-code/login-code.model.js';

@Injectable()
export class LoginCodeMemoryRepository implements LoginCodeRepository {
  private readonly codes = new Map<string, LoginCodeData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(code: LoginCode): Promise<void> {
    const { email } = code;
    const previous = this.codes.get(email);
    this.unitOfWork.onRollback(() => {
      if (previous) this.codes.set(email, previous);
      else this.codes.delete(email);
    });
    this.codes.set(email, code.toData());
  }

  async findByEmail(email: string): Promise<LoginCode | undefined> {
    const data = this.codes.get(email);
    return data && LoginCode.restore(data);
  }

  async deleteExpired(until: Date): Promise<void> {
    for (const [key, data] of this.codes) {
      if (!(data.expiresAt <= until)) continue;
      this.unitOfWork.onRollback(() => this.codes.set(key, data));
      this.codes.delete(key);
    }
  }
}
