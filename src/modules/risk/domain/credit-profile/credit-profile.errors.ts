import { DomainError } from '../../../../kernel/domain-error.js';
import type { RejectionReason } from './credit-profile.model.js';

const MESSAGES: Record<RejectionReason, string> = {
  blocked: 'No puedes comprar en cuotas mientras tengas pagos atrasados.',
  'too-many-active-purchases':
    'Termina de pagar tu compra actual antes de hacer otra.',
  'limit-exceeded': 'La compra supera tu límite disponible.',
};

export class PurchaseRejectedError extends DomainError {
  constructor(readonly reason: RejectionReason) {
    super(MESSAGES[reason]);
  }
}

export class InvalidPurchaseAmountError extends DomainError {
  constructor() {
    super('El monto debe ser mayor que cero.');
  }
}

export class InvalidLimitReservationError extends DomainError {}
