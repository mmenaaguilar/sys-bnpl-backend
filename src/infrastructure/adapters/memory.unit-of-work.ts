import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import type { UnitOfWork } from '../contracts/unit-of-work.interface.js';

interface Transaction {
  open: boolean;
  readonly undo: (() => void)[];
  readonly afterCommit: (() => Promise<void>)[];
}

/**
 * Ejecuta una unidad a la vez. Los repositorios en memoria registran con
 * `onRollback` cómo deshacer cada escritura.
 */
@Injectable()
export class MemoryUnitOfWork implements UnitOfWork {
  private readonly storage = new AsyncLocalStorage<Transaction>();
  private lastRun: Promise<unknown> = Promise.resolve();

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.current()) return work();

    const transaction: Transaction = { open: true, undo: [], afterCommit: [] };
    const result = this.lastRun.then(() => this.execute(transaction, work));
    this.lastRun = result.catch(() => undefined);

    const value = await result;
    for (const action of transaction.afterCommit) await action();
    return value;
  }

  /** Fuera de una unidad de trabajo no hay nada que deshacer. */
  onRollback(undo: () => void): void {
    this.current()?.undo.push(undo);
  }

  /** Fuera de una unidad de trabajo se ejecuta de inmediato. */
  async afterCommit(action: () => Promise<void>): Promise<void> {
    const transaction = this.current();
    if (transaction) transaction.afterCommit.push(action);
    else await action();
  }

  private async execute<T>(
    transaction: Transaction,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await this.storage.run(transaction, work);
    } catch (error) {
      for (const undo of transaction.undo.toReversed()) undo();
      throw error;
    } finally {
      transaction.open = false;
    }
  }

  private current(): Transaction | undefined {
    const transaction = this.storage.getStore();
    return transaction?.open ? transaction : undefined;
  }
}
