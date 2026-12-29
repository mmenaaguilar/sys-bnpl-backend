import { AsyncLocalStorage } from 'node:async_hooks';
import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import type { UnitOfWork } from '../../contracts/unit-of-work.interface.js';

interface Transaction {
  open: boolean;
  readonly client: pg.PoolClient;
  readonly afterCommit: (() => Promise<void>)[];
}

const MAX_CONNECTIONS = 10;
const CONNECTION_TIMEOUT_MS = 5_000;
const MAX_TRIES = 25;
const RETRY_DELAY_MS = 15;
const MAX_RETRY_DELAY_MS = 400;

/**
 * Dos unidades chocaron: conflicto de lectura y escritura, espera cruzada o
 * registro que otra creó primero.
 */
const COLLISION_CODES = ['40001', '40P01', '23505'];

/** Convierte `bigint`, que PostgreSQL entrega como texto. */
function parseInteger(value: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new Error(`Número fuera de rango en la base de datos: ${value}`);
  }
  return number;
}

/** Conexión a PostgreSQL y unidades de trabajo sobre ella. */
export class PostgresDatabase implements UnitOfWork, OnApplicationShutdown {
  private readonly logger = new Logger(PostgresDatabase.name);
  private readonly storage = new AsyncLocalStorage<Transaction>();
  private readonly pool: pg.Pool;

  constructor(connectionString: string) {
    const types = new pg.TypeOverrides();
    types.setTypeParser(pg.types.builtins.INT8, parseInteger);
    this.pool = new pg.Pool({
      connectionString,
      types,
      max: MAX_CONNECTIONS,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    });
    this.pool.on('error', (error) =>
      this.logger.error(`Se perdió una conexión: ${error.message}`),
    );
  }

  /** Dentro de una unidad de trabajo usa su misma transacción. */
  async query<Row extends pg.QueryResultRow>(
    text: string,
    values: readonly unknown[] = [],
  ): Promise<Row[]> {
    const executor = this.current()?.client ?? this.pool;
    const { rows } = await executor.query<Row>(text, [...values]);
    return rows;
  }

  /** Si choca con otra unidad, la deshace y la repite completa. */
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.current()) return work();
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.execute(work);
      } catch (error) {
        if (attempt === MAX_TRIES || !isCollision(error)) throw error;
        const longest = Math.min(
          RETRY_DELAY_MS * 2 ** attempt,
          MAX_RETRY_DELAY_MS,
        );
        const delay = Math.random() * longest;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  /** Fuera de una unidad de trabajo se ejecuta de inmediato. */
  async afterCommit(action: () => Promise<void>): Promise<void> {
    const transaction = this.current();
    if (transaction) transaction.afterCommit.push(action);
    else await action();
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.pool.ended) await this.pool.end();
  }

  private async execute<T>(work: () => Promise<T>): Promise<T> {
    const { value, afterCommit } = await this.transact(work);
    for (const action of afterCommit) await action();
    return value;
  }

  private async transact<T>(work: () => Promise<T>) {
    const client = await this.pool.connect();
    const transaction: Transaction = { open: true, client, afterCommit: [] };
    let failure: Error | undefined;
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const value = await this.storage.run(transaction, work);
      await client.query('COMMIT');
      return { value, afterCommit: transaction.afterCommit };
    } catch (error) {
      await client.query('ROLLBACK').catch((cause: Error) => {
        failure = cause;
      });
      throw error;
    } finally {
      transaction.open = false;
      client.release(failure);
    }
  }

  private current(): Transaction | undefined {
    const transaction = this.storage.getStore();
    return transaction?.open ? transaction : undefined;
  }
}

function isCollision(error: unknown): boolean {
  return (
    error instanceof pg.DatabaseError &&
    COLLISION_CODES.includes(error.code ?? '')
  );
}
