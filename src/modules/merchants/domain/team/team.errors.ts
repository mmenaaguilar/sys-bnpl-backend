import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidInvitationEmailError extends DomainError {
  constructor() {
    super('Escribe un correo válido.');
  }
}

export class InvitationNotFoundError extends DomainError {
  constructor() {
    super('La invitación venció o es para otro correo.');
  }
}

export class AlreadyInTeamError extends DomainError {
  constructor() {
    super('Esa persona ya maneja la tienda.');
  }
}

export class TeamFullError extends DomainError {
  constructor(limit: number) {
    super(`Una tienda puede tener hasta ${limit} colaboradores.`);
  }
}
