import type { JournalEntry } from '../domain/journal-entry/journal-entry.js';

export const JOURNAL_ENTRY_REPOSITORY = Symbol('JournalEntryRepository');

/** Solo agrega y consulta: un asiento no se edita ni se borra. */
export interface JournalEntryRepository {
  add(entry: JournalEntry): Promise<void>;
  findByReference(reference: string): Promise<JournalEntry | undefined>;
  findAll(): Promise<JournalEntry[]>;
}
