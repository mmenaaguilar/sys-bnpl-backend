export const UNIT_OF_WORK = Symbol('UnitOfWork');

/**
 * Agrupa cambios que ocurren todos o ninguno.
 * No llames a una pasarela dentro de `run`: un cobro no se puede deshacer.
 */
export interface UnitOfWork {
  /** Si ya hay una unidad en curso, se une a ella. */
  run<T>(work: () => Promise<T>): Promise<T>;
}
