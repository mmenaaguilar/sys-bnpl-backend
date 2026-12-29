import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { JournalEntryRepository } from '../../contracts/journal-entry-repository.interface.js';
import type { JournalEntry } from '../../domain/journal-entry/journal-entry.js';

/** No hace copias porque `JournalEntry` es inmutable. */
@Injectable()
export class JournalEntryMemoryRepository implements JournalEntryRepository {
  private readonly entries = new Map<string, JournalEntry>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async add(entry: JournalEntry): Promise<void> {
    if (this.entries.has(entry.reference)) {
      throw new Error(`Referencia repetida: ${entry.reference}`);
    }
    this.unitOfWork.onRollback(() => this.entries.delete(entry.reference));
    this.entries.set(entry.reference, entry);
  }

  async findByReference(reference: string): Promise<JournalEntry | undefined> {
    return this.entries.get(reference);
  }

  async findAll(): Promise<JournalEntry[]> {
    return [...this.entries.values()];
  }
}
