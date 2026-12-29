import { Module } from '@nestjs/common';
import { AccountingService } from './accounting.service.js';
import { JournalEntryMemoryRepository } from './adapters/memory/journal-entry-memory.repository.js';
import { JOURNAL_ENTRY_REPOSITORY } from './contracts/journal-entry-repository.interface.js';

@Module({
  providers: [
    AccountingService,
    {
      provide: JOURNAL_ENTRY_REPOSITORY,
      useClass: JournalEntryMemoryRepository,
    },
  ],
  exports: [AccountingService],
})
export class AccountingModule {}
