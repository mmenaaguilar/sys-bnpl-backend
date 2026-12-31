import { BadRequestException } from '@nestjs/common';

const MAX_SIZE = 50;
const MAX_PAGE = 1_000_000;

/** Lee `page` y `size` de la dirección: cuántos saltar y cuántos traer. */
export function parsePage(
  query: Record<string, unknown>,
  defaultSize: number,
): { readonly offset: number; readonly limit: number } {
  const limit = parseCount(query, 'size', defaultSize, MAX_SIZE);
  const page = parseCount(query, 'page', 1, MAX_PAGE);
  return { offset: (page - 1) * limit, limit };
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
