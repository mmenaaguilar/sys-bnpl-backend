import { Inject, Injectable } from '@nestjs/common';
import {
  PAYMENT_GATEWAYS,
  type PaymentGateways,
} from '../../contracts/payment-gateway.interface.js';

/** Códigos de los medios con los que se puede pagar ahora. */
@Injectable()
export class GetPaymentMethods {
  constructor(
    @Inject(PAYMENT_GATEWAYS) private readonly gateways: PaymentGateways,
  ) {}

  execute(): readonly string[] {
    return this.gateways.list();
  }
}
