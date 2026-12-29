import { Test } from '@nestjs/testing';
import { AppModule } from '../../app.module.js';
import {
  PAYMENT_GATEWAYS,
  type PaymentGateways,
} from './contracts/payment-gateway.interface.js';
import { UnsupportedPaymentMethodError } from './domain/payment/payment.errors.js';

describe('PaymentsModule', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const gatewaysWith = async (accessToken: string) => {
    vi.stubEnv('MERCADO_PAGO_ACCESS_TOKEN', accessToken);
    vi.stubEnv('MERCADO_PAGO_PAYER_EMAIL', 'comprador@example.com');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    return module.get<PaymentGateways>(PAYMENT_GATEWAYS);
  };

  it('ofrece Mercado Pago solo si está configurado', async () => {
    const configured = await gatewaysWith('token');
    expect(configured.get('mercado-pago').currency).toBe('PEN');

    const missing = await gatewaysWith('');
    expect(() => missing.get('mercado-pago')).toThrow(
      UnsupportedPaymentMethodError,
    );
  });
});
