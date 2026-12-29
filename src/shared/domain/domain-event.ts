/** Algo que ya ocurrió en un módulo y que otros pueden escuchar. */
export interface DomainEvent {
  readonly name: string;
  readonly occurredAt: Date;
}
