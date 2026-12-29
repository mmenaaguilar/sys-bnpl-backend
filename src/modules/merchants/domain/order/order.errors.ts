import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidOrderError extends DomainError {}

export class OrderAlreadyRegisteredError extends DomainError {
  constructor(merchantOrderId: string) {
    super(`El pedido ${merchantOrderId} ya se registró con otros datos.`);
  }
}

export class OrderNotFoundError extends DomainError {
  constructor() {
    super('El pedido no existe.');
  }
}

export class InvalidOrderStateError extends DomainError {
  constructor() {
    super('El pedido no admite este cambio.');
  }
}
