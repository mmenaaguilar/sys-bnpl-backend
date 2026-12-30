import { DomainError } from '../../../../kernel/domain-error.js';

export class InvalidMerchantError extends DomainError {}

export class InvalidCompanyError extends DomainError {}

export class MissingCompanyError extends DomainError {
  constructor() {
    super('Falta que el dueño complete los datos de su empresa.');
  }
}

export class RucAlreadyUsedError extends DomainError {
  constructor() {
    super('Ese RUC ya lo usa la tienda de otra cuenta.');
  }
}

export class RucOwnerError extends DomainError {
  constructor() {
    super('Ese RUC es de otra persona: no contiene tu DNI.');
  }
}

export class MerchantClosedError extends DomainError {
  constructor() {
    super('La tienda está desvinculada y ya no se puede cambiar.');
  }
}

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
    super('No puedes comprar en cuotas en una tienda que manejas.');
  }
}
