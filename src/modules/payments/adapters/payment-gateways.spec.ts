import { createMercadoPago } from '../../../../test/mercado-pago.fixture.js';
import { createPaypal } from '../../../../test/paypal.fixture.js';
import { createStripe } from '../../../../test/stripe.fixture.js';
import { Money } from '../../../kernel/money/money.js';
import type {
  PaymentGateway,
  WebhookRequest,
} from '../contracts/payment-gateway.interface.js';
import { UnsupportedPaymentMethodError } from '../domain/payment/payment.errors.js';
import { PaymentGatewaysRegistry } from './payment-gateways.registry.js';
import { SimulatedGateway } from './simulated/simulated.gateway.js';

interface GatewayCase {
  readonly name: string;
  readonly create: () => {
    readonly gateway: PaymentGateway;
    readonly pay: (code: string) => void;
    readonly webhook: (code: string) => WebhookRequest;
    /** Cambia una parte del aviso que cubre la firma. */
    readonly alter: (webhook: WebhookRequest) => WebhookRequest;
    readonly disconnect: () => void;
  };
}

/** Cada pasarela nueva se agrega aquí y debe pasar las mismas pruebas. */
const cases: GatewayCase[] = [
  {
    name: 'simulated',
    create: () => {
      const gateway = new SimulatedGateway();
      return {
        gateway,
        pay: (code) => gateway.pay(code),
        webhook: (code) => gateway.createWebhook(code),
        alter: (webhook) => ({
          ...webhook,
          rawBody: Buffer.concat([webhook.rawBody, Buffer.from(' ')]),
        }),
        disconnect: () => gateway.simulate({ offline: true }),
      };
    },
  },
  {
    name: 'mercado-pago',
    create: () => {
      const { gateway, pay, webhook, disconnect } = createMercadoPago();
      return {
        gateway,
        pay,
        webhook,
        alter: (request) => ({
          ...request,
          rawBody: Buffer.from(
            JSON.stringify({ type: 'order', data: { id: 'ORDTST2' } }),
          ),
        }),
        disconnect,
      };
    },
  },
  {
    name: 'stripe',
    create: () => {
      const { gateway, pay, webhook, disconnect } = createStripe();
      return {
        gateway,
        pay: (code) => pay(code),
        webhook: (code) => webhook(code),
        alter: (request) => ({
          ...request,
          rawBody: Buffer.concat([request.rawBody, Buffer.from(' ')]),
        }),
        disconnect,
      };
    },
  },
  {
    name: 'paypal',
    create: () => {
      const { gateway, setCapture, webhook, disconnect } = createPaypal();
      return {
        gateway,
        pay: (code) => setCapture(code),
        webhook: (code) => webhook(code),
        alter: (request) => ({
          ...request,
          rawBody: Buffer.concat([request.rawBody, Buffer.from(' ')]),
        }),
        disconnect,
      };
    },
  },
];

describe.each(cases)('Pasarela $name', ({ create }) => {
  let setup: ReturnType<typeof create>;
  let amount: Money;

  beforeEach(() => {
    setup = create();
    amount = Money.of(75_00, setup.gateway.currency);
  });

  const createCharge = async (attemptId = 'attempt-1') => {
    const creation = await setup.gateway.createCharge({
      attemptId,
      amount,
      returnUrl: 'http://localhost/return',
      expiresAt: new Date('2026-01-10T12:10:00Z'),
    });
    if (creation.status !== 'created') throw new Error(creation.status);
    return creation;
  };

  it('crea un cobro pendiente con su enlace, sin duplicarlo', async () => {
    const first = await createCharge();

    expect(first.paymentUrl).toMatch(/^https?:/);
    expect(await createCharge()).toEqual(first);
    const { gatewayCode } = first;
    expect(
      await setup.gateway.findCharge({ attemptId: 'attempt-1', gatewayCode }),
    ).toEqual({ status: 'pending' });
  });

  it('informa el cobro aprobado con su monto', async () => {
    const { gatewayCode } = await createCharge();
    setup.pay(gatewayCode);

    const expected = { status: 'approved', gatewayCode, amount };
    const query = { attemptId: 'attempt-1', gatewayCode };
    expect(await setup.gateway.findCharge(query)).toEqual(expected);
    expect(await setup.gateway.closeCharge(query)).toEqual(expected);
  });

  it('cierra un cobro pendiente y distingue uno inexistente', async () => {
    const { gatewayCode } = await createCharge();

    expect(
      await setup.gateway.closeCharge({ attemptId: 'attempt-1', gatewayCode }),
    ).toEqual({ status: 'closed' });
    expect(await setup.gateway.findCharge({ attemptId: 'x' })).toEqual({
      status: 'not-found',
    });
  });

  it('reembolsa una sola vez aunque se repita', async () => {
    const { gatewayCode } = await createCharge();
    const request = { refundId: 'r', chargeCode: gatewayCode, amount };
    expect((await setup.gateway.refund(request)).status).toBe('rejected');

    setup.pay(gatewayCode);
    const refund = await setup.gateway.refund(request);
    expect(refund.status).toBe('completed');
    expect(await setup.gateway.refund(request)).toEqual(refund);
  });

  it('acepta su firma y rechaza un aviso alterado o sin firma', async () => {
    const { gatewayCode } = await createCharge();
    const webhook = setup.webhook(gatewayCode);

    expect(await setup.gateway.readWebhook(webhook)).toMatchObject({
      status: 'valid',
      attemptId: 'attempt-1',
    });
    const invalid = { status: 'invalid-signature' };
    expect(await setup.gateway.readWebhook(setup.alter(webhook))).toEqual(
      invalid,
    );
    expect(
      await setup.gateway.readWebhook({ ...webhook, headers: {} }),
    ).toEqual(invalid);
  });

  it('sin respuesta devuelve unknown en lugar de fallar', async () => {
    const { gatewayCode } = await createCharge();
    setup.disconnect();

    const query = { attemptId: 'attempt-1', gatewayCode };
    const results = await Promise.all([
      setup.gateway.findCharge(query),
      setup.gateway.closeCharge(query),
      setup.gateway.refund({ refundId: 'r', chargeCode: gatewayCode, amount }),
    ]);
    expect(results.map(({ status }) => status)).toEqual([
      'unknown',
      'unknown',
      'unknown',
    ]);
  });
});

describe('PaymentGatewaysRegistry', () => {
  it('rechaza un medio de pago que no está registrado', () => {
    const gateway = new SimulatedGateway();
    const registry = new PaymentGatewaysRegistry([gateway]);

    expect(registry.list()).toEqual(['simulated']);
    expect(registry.get('simulated')).toBe(gateway);
    expect(() => registry.get('cash')).toThrow(UnsupportedPaymentMethodError);
  });
});
