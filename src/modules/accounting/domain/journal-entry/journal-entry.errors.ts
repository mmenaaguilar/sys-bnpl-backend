import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidJournalEntryError extends DomainError {}

export class UnbalancedJournalEntryError extends DomainError {
  constructor() {
    super('El asiento no cuadra: el debe y el haber deben sumar lo mismo.');
  }
}

export class ReferenceAlreadyUsedError extends DomainError {
  constructor(reference: string) {
    super(`La referencia ${reference} ya tiene un asiento con otros datos.`);
  }
}

export class JournalEntryNotFoundError extends DomainError {
  constructor(reference: string) {
    super(`No existe un asiento con la referencia ${reference}.`);
  }
}
