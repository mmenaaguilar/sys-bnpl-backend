import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidEmailError extends DomainError {
  constructor() {
    super('Escribe un correo válido.');
  }
}

export class InvalidProfileError extends DomainError {}

export class ProfileAlreadyCompletedError extends DomainError {
  constructor() {
    super('Tus datos ya están completos.');
  }
}

export class DniAlreadyUsedError extends DomainError {
  constructor() {
    super('Ese DNI ya tiene una cuenta. Entra con el correo que usaste antes.');
  }
}
