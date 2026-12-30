import { DomainError } from '../../../../kernel/domain-error.js';

export class NoticeNotFoundError extends DomainError {
  constructor() {
    super('El aviso no existe.');
  }
}
