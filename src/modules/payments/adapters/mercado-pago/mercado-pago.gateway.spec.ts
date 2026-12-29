import { Logger } from '@nestjs/common';
import { createMercadoPago } from '../../../../../test/mercado-pago.fixture.js';
import { Money } from '../../../../kernel/money/money.js';

const amount = Money.of(75_05, 'PEN');

describe('MercadoPagoGateway', () => {
  let app: ReturnType<typeof createMercadoPago>;

  beforeEach(() => {
    Logger.overrideLogger(false);
    app = createMercadoPago();
  });

  const create = (returnUrl = 'http://localhost:4200/credits/1') =>
    app.gateway.createCharge({
      attemptId: 'attempt-1',
      amount,
      returnUrl,
      expiresAt: new Date('2026-01-10T12:10:00Z'),
    });

  const createOrder = async () => {
    const creation = await create();
    if (creation.status !== 'created') throw new Error(creation.status);
    return creation.gatewayCode;
  };

  it('pide el cobro completo, con vencimiento y sin duplicados', async () => {
    await create();

    const [call] = app.calls;
    expect(call?.headers.get('X-Idempotency-Key')).toBe('attempt-1');
    expect(call?.headers.get('Authorization')).toBe('Bearer token-de-prueba');
    expect(call?.body).toMatchObject({
      type: 'online',
      external_reference: 'attempt-1',
      total_amount: '75.05',
      expiration_time: 'PT10M',
      payer: { email: 'comprador@example.com' },
      items: [{ quantity: 1, unit_price: '75.05' }],
      config: { payment_method: { max_installments: 1 } },
    });
  });

  it('solo pide volver automáticamente a una dirección segura', async () => {
    await create();
    await create('https://bnpl.pe/credits/1');

    const online = app.calls.map(
      ({ body }) => (body?.['config'] as { online: object }).online,
    );
    expect(online[0]).not.toHaveProperty('auto_return');
    expect(online[1]).toMatchObject({ auto_return: 'all' });
  });

  it.each([
    [400, 'rejected'],
    [401, 'rejected'],
    [409, 'unknown'],
    [429, 'unknown'],
    [500, 'unknown'],
  ])('al crear, un error %i es %s', async (status, expected) => {
    app.respondWith(() => Response.json({}, { status }));

    expect((await create()).status).toBe(expected);
  });

  it('una respuesta ilegible es incierta, no un rechazo', async () => {
    app.respondWith(() => new Response('<html>', { status: 200 }));

    expect(await create()).toEqual({ status: 'unknown' });
  });

  it.each([
    ['created', 'pending'],
    ['processing', 'pending'],
    ['action_required', 'pending'],
    ['canceled', 'closed'],
    ['expired', 'closed'],
    ['refunded', 'closed'],
    ['algo-nuevo', 'unknown'],
  ])('traduce la order %s como %s', async (status, expected) => {
    const gatewayCode = await createOrder();
    app.update(gatewayCode, { status });

    expect(
      await app.gateway.findCharge({ attemptId: 'attempt-1', gatewayCode }),
    ).toEqual({ status: expected });
  });

  it('sin el código busca el cobro, pero no confía en ese estado', async () => {
    const id = await createOrder();
    app.pay(id);
    app.respondWith(({ url }) =>
      url.searchParams.has('external_reference')
        ? Response.json({
            data: [{ id, status: 'created', external_reference: 'attempt-1' }],
          })
        : undefined,
    );

    expect(
      await app.gateway.findCharge({ attemptId: 'attempt-1' }),
    ).toMatchObject({ status: 'approved', amount });
  });

  it('explica por qué se rechazó el pago', async () => {
    const gatewayCode = await createOrder();
    app.update(gatewayCode, {
      status: 'failed',
      status_detail: 'insufficient_amount',
    });

    expect(
      await app.gateway.findCharge({ attemptId: 'attempt-1', gatewayCode }),
    ).toEqual({ status: 'rejected', reason: 'Fondos insuficientes.' });
  });

  it.each([
    [{ total_paid_amount: '57' }, { status: 'approved', cents: 57_00 }],
    [{ total_paid_amount: '57.5' }, { status: 'approved', cents: 57_50 }],
    [{ total_paid_amount: undefined }, { status: 'unknown' }],
    [{ currency: 'USD' }, { status: 'unknown' }],
  ])('informa el monto cobrado de verdad: %j', async (change, expected) => {
    const gatewayCode = await createOrder();
    app.pay(gatewayCode);
    app.update(gatewayCode, change);

    const state = await app.gateway.findCharge({
      attemptId: 'attempt-1',
      gatewayCode,
    });
    expect({
      status: state.status,
      ...(state.status === 'approved' && { cents: state.amount.cents }),
    }).toEqual(expected);
  });

  it('si pagan justo al cerrar, informa el pago', async () => {
    const gatewayCode = await createOrder();
    app.respondWith(({ url }) => {
      if (url.pathname.endsWith('/cancel')) app.pay(gatewayCode);
      return undefined;
    });

    expect(
      await app.gateway.closeCharge({ attemptId: 'attempt-1', gatewayCode }),
    ).toMatchObject({ status: 'approved', amount });
  });

  it('sin el código también encuentra y cierra el cobro', async () => {
    await createOrder();

    expect(await app.gateway.findCharge({ attemptId: 'attempt-1' })).toEqual({
      status: 'pending',
    });
    expect(await app.gateway.closeCharge({ attemptId: 'attempt-1' })).toEqual({
      status: 'closed',
    });
  });

  it('no cierra un pago que Mercado Pago está revisando', async () => {
    const gatewayCode = await createOrder();
    app.update(gatewayCode, { status: 'processing' });

    expect(
      await app.gateway.closeCharge({ attemptId: 'attempt-1', gatewayCode }),
    ).toEqual({ status: 'pending' });
  });

  it('un reembolso en proceso queda pendiente hasta que termina', async () => {
    const chargeCode = await createOrder();
    app.pay(chargeCode);
    const refund = () =>
      app.gateway.refund({ refundId: 'refund-1', chargeCode, amount });
    app.respondWith(({ method }) =>
      method === 'POST' ? Response.json({ id: chargeCode }) : undefined,
    );
    expect(await refund()).toEqual({ status: 'pending' });

    app.update(chargeCode, { status: 'refunded' });
    expect(await refund()).toMatchObject({ status: 'completed' });
  });

  describe('avisos', () => {
    it('ignora los que no son de una order o no conocemos', async () => {
      const id = await createOrder();
      const ignored = { status: 'ignored' };

      expect(
        await app.gateway.readWebhook(app.webhook(id, { type: 'payment' })),
      ).toEqual(ignored);
      expect(await app.gateway.readWebhook(app.webhook('ORD9'))).toEqual(
        ignored,
      );
    });

    it('repetido tiene el mismo código', async () => {
      const webhook = app.webhook(await createOrder());

      expect(await app.gateway.readWebhook(webhook)).toEqual(
        await app.gateway.readWebhook(webhook),
      );
    });

    it('rechaza todos si falta la clave o el cuerpo es ilegible', async () => {
      const id = await createOrder();
      const invalid = { status: 'invalid-signature' };
      const unsigned = createMercadoPago({ webhookSecret: undefined });

      expect(await unsigned.gateway.readWebhook(app.webhook(id))).toEqual(
        invalid,
      );
      expect(
        await app.gateway.readWebhook({
          ...app.webhook(id),
          rawBody: Buffer.from('{'),
        }),
      ).toEqual(invalid);
    });

    it('si no puede consultar la order, pide que lo repitan', async () => {
      const webhook = app.webhook(await createOrder());
      app.disconnect();

      await expect(app.gateway.readWebhook(webhook)).rejects.toMatchObject({
        status: 503,
      });
    });
  });
});
