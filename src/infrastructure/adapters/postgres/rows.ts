import { type Currency, Money } from '../../../kernel/money/money.js';

/** Un `null` de la base es un dato ausente en el dominio. */
export const optional = <T>(value: T | null): T | undefined =>
  value ?? undefined;

export const toMoney = (cents: number, currency: string): Money =>
  Money.of(cents, currency as Currency);

/** Las fechas dentro de un JSON llegan como texto. */
export const optionalDate = (value: string | null): Date | undefined =>
  value === null ? undefined : new Date(value);
