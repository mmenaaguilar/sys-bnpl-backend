const DAY_MS = 86_400_000;
/** Perú está cinco horas detrás de UTC todo el año. */
const OFFSET_MS = 5 * 3_600_000;

/** Número de día en Perú; sirve para contar días entre dos fechas. */
export const dayNumber = (date: Date): number =>
  Math.floor((date.getTime() - OFFSET_MS) / DAY_MS);

/** Último instante, en Perú, del día que llega `days` después de la fecha. */
export const endOfDayAfter = (date: Date, days: number): Date =>
  new Date((dayNumber(date) + days + 1) * DAY_MS + OFFSET_MS - 1);
