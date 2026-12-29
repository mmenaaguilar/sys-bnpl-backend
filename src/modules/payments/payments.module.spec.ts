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

  it('ofrece Stripe solo si está configurado', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_clave');
    expect((await gatewaysWith('')).list()).toEqual(['simulated', 'stripe']);

    vi.stubEnv('STRIPE_SECRET_KEY', '');
    expect((await gatewaysWith('')).list()).toEqual(['simulated']);
  });

  it('ofrece PayPal solo si está configurado', async () => {
    vi.stubEnv('PAYPAL_CLIENT_ID', 'cliente');
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secreto');
    expect((await gatewaysWith('')).list()).toEqual(['simulated', 'paypal']);

    vi.stubEnv('PAYPAL_CLIENT_SECRET', '');
    expect((await gatewaysWith('')).list()).toEqual(['simulated']);
  });
});
