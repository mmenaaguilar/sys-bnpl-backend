import { Global, Module } from '@nestjs/common';
import { ConsoleNotifier } from './adapters/console.notifier.js';
import {
  type AfterCommit,
  MemoryEventBus,
} from './adapters/memory.event-bus.js';
import { MemoryUnitOfWork } from './adapters/memory.unit-of-work.js';
import { openDatabase } from './adapters/persistence.js';
import { PostgresDatabase } from './adapters/postgres/postgres.database.js';
import { SystemClock } from './adapters/system.clock.js';
import { AuthenticatorsRegistry } from './auth/authenticators.registry.js';
import { AUTHENTICATORS } from './contracts/authenticator.interface.js';
import { CLOCK } from './contracts/clock.interface.js';
import { EVENT_BUS } from './contracts/event-bus.interface.js';
import { NOTIFIER } from './contracts/notifier.interface.js';
import { UNIT_OF_WORK } from './contracts/unit-of-work.interface.js';

@Global()
@Module({
  providers: [
    MemoryUnitOfWork,
    { provide: PostgresDatabase, useFactory: openDatabase },
    {
      provide: UNIT_OF_WORK,
      inject: [PostgresDatabase, MemoryUnitOfWork],
      useFactory: (
        database: PostgresDatabase | null,
        memory: MemoryUnitOfWork,
      ) => database ?? memory,
    },
    {
      provide: EVENT_BUS,
      inject: [UNIT_OF_WORK],
      useFactory: (unitOfWork: AfterCommit) => new MemoryEventBus(unitOfWork),
    },
    { provide: CLOCK, useClass: SystemClock },
    { provide: NOTIFIER, useClass: ConsoleNotifier },
    { provide: AUTHENTICATORS, useClass: AuthenticatorsRegistry },
  ],
  exports: [
    MemoryUnitOfWork,
    PostgresDatabase,
    UNIT_OF_WORK,
    EVENT_BUS,
    CLOCK,
    NOTIFIER,
    AUTHENTICATORS,
  ],
})
export class InfrastructureModule {}
