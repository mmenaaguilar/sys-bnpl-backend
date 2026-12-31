import { BadRequestException } from '@nestjs/common';
import type { OrderFilter } from '../../contracts/order-repository.interface.js';

const DEFAULT_SIZE = 5;
const MAX_SIZE = 50;
const MAX_PAGE = 1_000_000;
const DAY_MS = 86_400_000;

/** Lee `page`, `size` y `day` de la dirección. El día es el de Perú. */
export function parseOrderQuery(query: Record<string, unknown>): OrderFilter {
  const limit = parseCount(query, 'size', DEFAULT_SIZE, MAX_SIZE);
  const page = parseCount(query, 'page', 1, MAX_PAGE);
  return { offset: (page - 1) * limit, limit, ...parseDay(query.day) };
}

function parseCount(
  query: Record<string, unknown>,
  name: string,
  fallback: number,
  max: number,
): number {
  const text = query[name];
  if (text === undefined) return fallback;
  const count =
    typeof text === 'string' && /^\d{1,7}$/.test(text) ? Number(text) : 0;
  if (count < 1 || count > max) {
    throw new BadRequestException(
      `El campo ${name} debe ser un número del 1 al ${max}.`,
    );
  }
  return count;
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
