import type {
  PaymentGateway,
  PaymentGateways,
} from '../contracts/payment-gateway.interface.js';
import { UnsupportedPaymentMethodError } from '../domain/payment/payment.errors.js';

export class PaymentGatewaysRegistry implements PaymentGateways {
  constructor(private readonly gateways: readonly PaymentGateway[]) {}

  get(method: string): PaymentGateway {
    const gateway = this.gateways.find(
      (candidate) => candidate.method === method,
    );
    if (!gateway) throw new UnsupportedPaymentMethodError();
    return gateway;
  }
}
