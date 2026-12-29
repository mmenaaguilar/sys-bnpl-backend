import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidLoginCodeError extends DomainError {
  constructor() {
    super('El código no es correcto o ya venció. Puedes pedir otro.');
  }
}

export class LoginCodeNotSentError extends DomainError {
  constructor() {
    super('No pudimos enviar el código. Inténtalo otra vez en unos minutos.');
  }
}

export class TooManyLoginCodesError extends DomainError {
  constructor() {
    super('Pediste varios códigos seguidos. Espera unos minutos.');
  }
}
