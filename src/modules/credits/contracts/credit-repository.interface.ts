import type { Page } from '../../../kernel/batches.js';
import type { Money } from '../../../kernel/money/money.js';
import type { Credit } from '../domain/credit/credit.js';

export const CREDIT_REPOSITORY = Symbol('CreditRepository');

/** Suma de los créditos en curso, con o sin atrasos. */
export interface ActiveCreditTotals {
  readonly activeCredits: number;
  readonly overdueCredits: number;
  /** Lo que falta cobrar, con mora. */
  readonly outstanding: Money;
  readonly overdue: Money;
}

export interface CreditRepository {
  save(credit: Credit): Promise<void>;
  findById(id: string): Promise<Credit | undefined>;
  findByOrder(orderId: string): Promise<Credit | undefined>;
  findByCustomer(customerId: string): Promise<Credit[]>;
  sumActive(): Promise<ActiveCreditTotals>;
  /** Los `id` sin la primera cuota pagada, creados hasta una fecha. */
  findNotStarted(createdUntil: Date, page: Page): Promise<string[]>;
  /** Los `id` con cuotas recién vencidas o que se deben dar por perdidos. */
  findNewlyOverdue(now: Date, page: Page): Promise<string[]>;
  /** Los `id` con algún recordatorio por enviar. */
  findToRemind(now: Date, daysBefore: number, page: Page): Promise<string[]>;
}
