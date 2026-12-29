import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidCredentialsError extends DomainError {
  constructor() {
    super(
      'El correo o la contraseña no son correctos. También puedes entrar con un código.',
    );
  }
}

export class TooManyPasswordAttemptsError extends DomainError {
  constructor() {
    super('Demasiados intentos. Entra con un código o espera unos minutos.');
  }
}
