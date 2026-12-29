import type { Page } from '../../../kernel/batches.js';
import type { Refund } from '../domain/refund/refund.js';

export const REFUND_REPOSITORY = Symbol('RefundRepository');

export interface RefundRepository {
  save(refund: Refund): Promise<void>;
  findById(id: string): Promise<Refund | undefined>;
  findByReference(reference: string): Promise<Refund[]>;
  /** Los `id` sin completar, salvo los que agotaron sus intentos. */
  findToSend(maxFailures: number, page: Page): Promise<string[]>;
  /** Los `id` de devoluciones completadas que nadie ha registrado aún. */
  findToApply(page: Page): Promise<string[]>;
}
