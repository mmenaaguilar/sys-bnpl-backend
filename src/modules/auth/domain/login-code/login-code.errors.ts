import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidLoginCodeError extends DomainError {
  constructor() {
    super('El código no es correcto o ya venció. Puedes pedir otro.');
  }
}

export class TooManyLoginCodesError extends DomainError {
  constructor() {
    super('Pediste varios códigos seguidos. Espera unos minutos.');
  }
}
