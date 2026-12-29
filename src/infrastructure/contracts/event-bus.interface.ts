import type { DomainEvent } from '../../kernel/domain-event.js';

export const EVENT_BUS = Symbol('EventBus');

export type EventHandler<E extends DomainEvent> = (event: E) => Promise<void>;

export interface EventBus {
  /**
   * Dentro de una unidad de trabajo, el evento se entrega cuando esta termina
   * bien y se descarta si falla. El fallo de un oyente no afecta a quien publica.
   */
  publish(event: DomainEvent): Promise<void>;
  subscribe<E extends DomainEvent>(
    name: E['name'],
    handler: EventHandler<E>,
  ): void;
}
