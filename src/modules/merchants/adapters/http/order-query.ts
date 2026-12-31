import { BadRequestException } from '@nestjs/common';
import { parsePage } from '../../../../infrastructure/http/page-query.js';
import type { OrderFilter } from '../../contracts/order-repository.interface.js';

const DEFAULT_SIZE = 5;
const DAY_MS = 86_400_000;

/** Lee `page`, `size` y `day` de la dirección. El día es el de Perú. */
export function parseOrderQuery(query: Record<string, unknown>): OrderFilter {
  return { ...parsePage(query, DEFAULT_SIZE), ...parseDay(query.day) };
}

/** Perú está cinco horas detrás de UTC todo el año. */
function parseDay(day: unknown): Pick<OrderFilter, 'from' | 'until'> {
  if (day === undefined) return {};
  const isDay =
    typeof day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(Date.parse(day)) &&
    new Date(day).toISOString().startsWith(day);
  if (!isDay) {
    throw new BadRequestException('El día no es válido. Ejemplo: 2026-12-30.');
  }
  const from = new Date(`${day}T00:00:00-05:00`);
  return { from, until: new Date(from.getTime() + DAY_MS) };
}
