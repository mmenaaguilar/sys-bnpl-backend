import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidRefundStateError extends DomainError {
  constructor() {
    super('El reembolso no admite este cambio.');
  }
}
