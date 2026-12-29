import { Global, Module } from '@nestjs/common';
import { ConsoleNotifier } from './adapters/console.notifier.js';
import { MemoryEventBus } from './adapters/memory.event-bus.js';
import { MemoryUnitOfWork } from './adapters/memory.unit-of-work.js';
import { SystemClock } from './adapters/system.clock.js';
import { CLOCK } from './contracts/clock.interface.js';
import { EVENT_BUS } from './contracts/event-bus.interface.js';
import { NOTIFIER } from './contracts/notifier.interface.js';
import { UNIT_OF_WORK } from './contracts/unit-of-work.interface.js';

@Global()
@Module({
  providers: [
    MemoryUnitOfWork,
    { provide: UNIT_OF_WORK, useExisting: MemoryUnitOfWork },
    { provide: EVENT_BUS, useClass: MemoryEventBus },
    { provide: CLOCK, useClass: SystemClock },
    { provide: NOTIFIER, useClass: ConsoleNotifier },
  ],
  // MemoryUnitOfWork se exporta para los repositorios en memoria.
  exports: [MemoryUnitOfWork, UNIT_OF_WORK, EVENT_BUS, CLOCK, NOTIFIER],
})
export class InfrastructureModule {}
