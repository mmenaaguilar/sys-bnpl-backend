import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidCreditError extends DomainError {}

export class CreditNotFoundError extends DomainError {
  constructor() {
    super('El crédito no existe.');
  }
}

export class OrderNotAvailableError extends DomainError {
  constructor() {
    super('El pedido no está disponible.');
  }
}

export class TermsNotAcceptedError extends DomainError {
  constructor() {
    super('Debes aceptar las condiciones del crédito.');
  }
}

export class InvalidCreditStateError extends DomainError {
  constructor() {
    super('El crédito no admite este cambio.');
  }
}

export class InstallmentNotPayableError extends DomainError {}

export class PaymentInProgressError extends DomainError {
  constructor() {
    super('Hay un pago en curso. Inténtalo cuando termine.');
  }
}
