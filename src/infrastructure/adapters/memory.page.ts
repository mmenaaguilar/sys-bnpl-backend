import type { Page } from '../../kernel/batches.js';

/** Ordena las claves y devuelve la parte pedida. */
export const pageOf = (
  keys: readonly string[],
  { after, limit }: Page,
): string[] =>
  keys
    .filter((key) => key > after)
    .toSorted((left, right) => (left < right ? -1 : 1))
    .slice(0, limit);
