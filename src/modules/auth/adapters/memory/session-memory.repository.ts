import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { SessionRepository } from '../../contracts/session-repository.interface.js';
import type { Session } from '../../domain/session/session.model.js';

@Injectable()
export class SessionMemoryRepository implements SessionRepository {
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async add(session: Session): Promise<void> {
    this.unitOfWork.onRollback(() => this.sessions.delete(session.tokenHash));
    this.sessions.set(session.tokenHash, session);
  }

  async find(tokenHash: string): Promise<Session | undefined> {
    return this.sessions.get(tokenHash);
  }

  async delete(tokenHash: string): Promise<void> {
    const previous = this.sessions.get(tokenHash);
    if (!previous) return;
    this.unitOfWork.onRollback(() => this.sessions.set(tokenHash, previous));
    this.sessions.delete(tokenHash);
  }

  async deleteOthers(accountId: string, keptTokenHash: string): Promise<void> {
    const others = [...this.sessions.values()].filter(
      (session) =>
        session.accountId === accountId && session.tokenHash !== keptTokenHash,
    );
    for (const { tokenHash } of others) await this.delete(tokenHash);
  }

  deleteAll(accountId: string): Promise<void> {
    return this.deleteOthers(accountId, '');
  }

  async deleteExpired(until: Date): Promise<void> {
    for (const [key, data] of this.sessions) {
      if (!(data.expiresAt <= until)) continue;
      this.unitOfWork.onRollback(() => this.sessions.set(key, data));
      this.sessions.delete(key);
    }
  }
}
