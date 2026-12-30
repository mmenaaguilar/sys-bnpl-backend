import type { Page } from '../../../kernel/batches.js';
import type { Credit } from '../domain/credit/credit.js';

export const CREDIT_REPOSITORY = Symbol('CreditRepository');

export interface CreditRepository {
  save(credit: Credit): Promise<void>;
  findById(id: string): Promise<Credit | undefined>;
  findByOrder(orderId: string): Promise<Credit | undefined>;
  findByCustomer(customerId: string): Promise<Credit[]>;
  /** Los activos, con o sin atrasos. */
  findActive(): Promise<Credit[]>;
  /** Los `id` sin la primera cuota pagada, creados hasta una fecha. */
  findNotStarted(createdUntil: Date, page: Page): Promise<string[]>;
  /** Los `id` con cuotas recién vencidas o que se deben dar por perdidos. */
  findNewlyOverdue(now: Date, page: Page): Promise<string[]>;
  /** Los `id` con algún recordatorio por enviar. */
  findToRemind(now: Date, daysBefore: number, page: Page): Promise<string[]>;
}
