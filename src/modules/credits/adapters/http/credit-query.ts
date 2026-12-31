import { BadRequestException } from '@nestjs/common';
import { parsePage } from '../../../../infrastructure/http/page-query.js';
import type { CreditFilter } from '../../contracts/credit-repository.interface.js';

const DEFAULT_SIZE = 4;
const MAX_IDS = 50;

/** Lee `page`, `size`, `orderId` e `ids`, separados por comas, de la dirección. */
export function parseCreditQuery(query: Record<string, unknown>): CreditFilter {
  const orderId = parseText(query, 'orderId');
  const ids = parseText(query, 'ids')?.split(',');
  if (ids && ids.length > MAX_IDS) {
    throw new BadRequestException(`Pide hasta ${MAX_IDS} compras a la vez.`);
  }
  return {
    ...parsePage(query, DEFAULT_SIZE),
    ...(orderId && { orderId }),
    ...(ids && { ids }),
  };
}

function parseText(
  query: Record<string, unknown>,
  name: string,
): string | undefined {
  const text = query[name];
  if (text === undefined) return undefined;
  if (typeof text !== 'string' || text === '') {
    throw new BadRequestException(`El campo ${name} no es válido.`);
  }
  return text;
}
