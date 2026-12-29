import { Logger } from '@nestjs/common';
import type {
  EventBus,
  EventHandler,
} from '../contracts/event-bus.interface.js';
import type { DomainEvent } from '../../kernel/domain-event.js';

/** Unidad de trabajo que puede esperar a guardar antes de hacer algo. */
export interface AfterCommit {
  afterCommit(action: () => Promise<void>): Promise<void>;
}

/** Entrega los eventos dentro de este mismo proceso. */
export class MemoryEventBus implements EventBus {
  private readonly logger = new Logger(MemoryEventBus.name);
  private readonly handlers = new Map<string, EventHandler<DomainEvent>[]>();

  constructor(private readonly unitOfWork: AfterCommit) {}

  async publish(event: DomainEvent): Promise<void> {
    await this.unitOfWork.afterCommit(() => this.deliver(event));
  }

  subscribe<E extends DomainEvent>(
    name: E['name'],
    handler: EventHandler<E>,
  ): void {
    const handlers = this.handlers.get(name) ?? [];
    handlers.push(handler as EventHandler<DomainEvent>);
    this.handlers.set(name, handlers);
  }

  private async deliver(event: DomainEvent): Promise<void> {
    for (const handler of this.handlers.get(event.name) ?? []) {
      try {
        await handler(event);
      } catch (error) {
        this.logger.error(`Falló un oyente de ${event.name}`, error);
      }
    }
  }
}
