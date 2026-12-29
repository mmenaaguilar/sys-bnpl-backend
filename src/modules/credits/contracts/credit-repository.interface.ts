import type { Credit } from '../domain/credit/credit.js';

export const CREDIT_REPOSITORY = Symbol('CreditRepository');

export interface CreditRepository {
  save(credit: Credit): Promise<void>;
  findById(id: string): Promise<Credit | undefined>;
  findByOrder(orderId: string): Promise<Credit | undefined>;
  findByCustomer(customerId: string): Promise<Credit[]>;
  /** Los que aún esperan algún pago, incluidos los dados por perdidos. */
  findOpen(): Promise<Credit[]>;
  /** Los anulados o devueltos desde una fecha. */
  findClosedSince(date: Date): Promise<Credit[]>;
}
