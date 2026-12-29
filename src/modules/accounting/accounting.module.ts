import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
import { AccountingService } from './accounting.service.js';
import { JournalEntryMemoryRepository } from './adapters/memory/journal-entry-memory.repository.js';
import { JournalEntryPostgresRepository } from './adapters/postgres/journal-entry-postgres.repository.js';
import { JOURNAL_ENTRY_REPOSITORY } from './contracts/journal-entry-repository.interface.js';

@Module({
  providers: [
    AccountingService,
    persisted(
      JOURNAL_ENTRY_REPOSITORY,
      JournalEntryMemoryRepository,
      JournalEntryPostgresRepository,
    ),
  ],
  exports: [AccountingService],
})
export class AccountingModule {}
