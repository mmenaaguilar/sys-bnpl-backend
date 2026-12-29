import type { Refund } from '../domain/refund/refund.js';

export const REFUND_REPOSITORY = Symbol('RefundRepository');

export interface RefundRepository {
  save(refund: Refund): Promise<void>;
  findById(id: string): Promise<Refund | undefined>;
  findByReference(reference: string): Promise<Refund[]>;
  /** Todos los que no se han completado, también los fallidos. */
  findUnfinished(): Promise<Refund[]>;
}
