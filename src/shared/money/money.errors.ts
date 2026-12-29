import { DomainError } from '../domain/domain-error.js';

export class InvalidMoneyError extends DomainError {}

export class CurrencyMismatchError extends DomainError {
  constructor(left: string, right: string) {
    super(`No se pueden operar montos en ${left} y ${right}.`);
  }
}
