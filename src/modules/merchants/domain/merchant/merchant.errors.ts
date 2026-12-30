import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidMerchantError extends DomainError {}

export class MerchantNotFoundError extends DomainError {
  constructor() {
    super('La tienda no existe.');
  }
}

export class MerchantNotActiveError extends DomainError {
  constructor() {
    super('La tienda no está activa y no puede vender.');
  }
}

export class TooManyMerchantsError extends DomainError {
  constructor(limit: number) {
    super(`Puedes tener hasta ${limit} tiendas.`);
  }
}

export class OwnMerchantPurchaseError extends DomainError {
  constructor() {
    super('No puedes comprar en cuotas en tu propia tienda.');
  }
}
