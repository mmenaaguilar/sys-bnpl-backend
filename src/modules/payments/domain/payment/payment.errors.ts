import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidExchangeRateError extends DomainError {}

export class InvalidPaymentError extends DomainError {}

export class UnsupportedPaymentMethodError extends DomainError {
  constructor() {
    super('El medio de pago no está disponible.');
  }
}

export class PaymentNotFoundError extends DomainError {
  constructor() {
    super('El pago no existe.');
  }
}

export class PaymentAlreadyPaidError extends DomainError {
  constructor() {
    super('Este pago ya se completó.');
  }
}

export class AttemptInProgressError extends DomainError {
  constructor() {
    super('Ya hay un intento de pago en curso.');
  }
}

export class InvalidAttemptStateError extends DomainError {
  constructor() {
    super('El intento de pago ya no admite este cambio.');
  }
}

export class AttemptNotApprovedError extends DomainError {
  constructor() {
    super('Solo se puede reembolsar un pago cobrado.');
  }
}
