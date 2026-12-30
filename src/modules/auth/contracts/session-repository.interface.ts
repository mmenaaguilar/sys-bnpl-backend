import type { Session } from '../domain/session/session.model.js';

export const SESSION_REPOSITORY = Symbol('SessionRepository');

export interface SessionRepository {
  add(session: Session): Promise<void>;
  find(tokenHash: string): Promise<Session | undefined>;
  delete(tokenHash: string): Promise<void>;
  /** Cierra las demás sesiones de una cuenta. */
  deleteOthers(accountId: string, keptTokenHash: string): Promise<void>;
  deleteAll(accountId: string): Promise<void>;
  /** Borra las que vencieron hasta una fecha. */
  deleteExpired(until: Date): Promise<void>;
}
