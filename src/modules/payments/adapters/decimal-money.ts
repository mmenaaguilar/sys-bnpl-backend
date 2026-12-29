import { type Currency, Money } from '../../../kernel/money/money.js';

/** Escribe un monto como lo piden las pasarelas: `75.05`. */
export const toDecimal = ({ cents }: Money): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** Lee un monto de una pasarela, o `undefined` si no es válido. */
export function fromDecimal(
  decimal: string | undefined,
  currency: Currency,
): Money | undefined {
  const [, units, fraction = ''] =
    /^(\d+)(?:\.(\d{1,2}))?$/.exec(decimal ?? '') ?? [];
  return units === undefined
    ? undefined
    : Money.of(Number(units) * 100 + Number(fraction.padEnd(2, '0')), currency);
}
