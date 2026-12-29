/** Parte de una lista ordenada por clave. */
export interface Page {
  /** Última clave de la parte anterior; vacío al empezar. */
  readonly after: string;
  readonly limit: number;
}

const BATCH_SIZE = 100;

/**
 * Recorre por lotes las claves que devuelve `find`, hasta `simultaneous` a la
 * vez. Avanza por la clave, así que lo que sigue pendiente no se repite.
 */
export async function processInBatches(
  find: (page: Page) => Promise<readonly string[]>,
  handle: (key: string) => Promise<void>,
  simultaneous = 1,
): Promise<void> {
  let after = '';
  let keys: readonly string[];
  do {
    keys = await find({ after, limit: BATCH_SIZE });
    const queue = keys.values();
    const work = async () => {
      for (const key of queue) await handle(key);
    };
    await Promise.all(Array.from({ length: simultaneous }, work));
    after = keys.at(-1) ?? after;
  } while (keys.length === BATCH_SIZE);
}
