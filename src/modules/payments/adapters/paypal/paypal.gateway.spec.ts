import { Logger } from '@nestjs/common';
import { createPaypal } from '../../../../../test/paypal.fixture.js';
import { Money } from '../../../../kernel/money/money.js';

const amount = Money.of(20_05, 'USD');

describe('PaypalGateway', () => {
  let app: ReturnType<typeof createPaypal>;

  beforeEach(() => {
    Logger.overrideLogger(false);
    app = createPaypal();
  });

  const create = () =>
    app.gateway.createCharge({
      attemptId: 'attempt-1',
      amount,
      returnUrl: 'http://localhost:4200/credits/1',
      expiresAt: new Date('2026-01-10T12:10:00Z'),
    });
  const createOrder = async () => {
    const creation = await create();
    if (creation.status !== 'created') throw new Error(creation.status);
    return creation.gatewayCode;
  };
  const query = (gatewayCode: string) => ({
    attemptId: 'attempt-1',
    gatewayCode,
  });

  it('pide el cobro en dólares y sin duplicados', async () => {
    await create();

    const [call] = app.callsTo('/v2/checkout/orders');
    expect(call?.headers.get('PayPal-Request-Id')).toBe('attempt-1');
    expect(call?.headers.get('Authorization')).toBe('Bearer acceso');
    expect(JSON.parse(call?.body ?? '')).toMatchObject({
      intent: 'CAPTURE',
      purchase_units: [
        {
          custom_id: 'attempt-1',
          amount: { currency_code: 'USD', value: '20.05' },
        },
      ],
    });
  });

  it.each([
    [400, 'rejected'],
    [401, 'rejected'],
    [422, 'rejected'],
    [409, 'unknown'],
    [429, 'unknown'],
    [500, 'unknown'],
  ])('al crear, un error %i es %s', async (status, expected) => {
    app.respondWith(({ path }) =>
      path.startsWith('/v2') ? Response.json({}, { status }) : undefined,
    );

    expect((await create()).status).toBe(expected);
  });

  it('reutiliza el acceso y lo renueva al vencer o si lo rechazan', async () => {
    const id = await createOrder();
    await app.gateway.findCharge(query(id));
    expect(app.callsTo('/token')).toHaveLength(1);

    app.advanceMinutes(60);
    await app.gateway.findCharge(query(id));
    expect(app.callsTo('/token')).toHaveLength(2);

    app.respondWith(({ method }) =>
      method === 'GET' ? Response.json({}, { status: 401 }) : undefined,
    );
    await app.gateway.findCharge(query(id));
    await app.gateway.findCharge(query(id));
    expect(app.callsTo('/token')).toHaveLength(3);
  });

  describe('captura', () => {
    it('cobra una sola vez cuando el cliente ya aprobó', async () => {
      const id = await createOrder();
      app.approve(id);
      const approved = { status: 'approved', gatewayCode: id, amount };

      expect(await app.gateway.findCharge(query(id))).toEqual(approved);
      expect(await app.gateway.findCharge(query(id))).toEqual(approved);
      expect(app.callsTo('/capture')).toHaveLength(1);
    });

    it('no captura nada si el cliente no aprobó', async () => {
      const id = await createOrder();

      expect(await app.gateway.findCharge(query(id))).toEqual({
        status: 'pending',
      });
      expect(app.callsTo('/capture')).toHaveLength(0);
    });

    it('si otra consulta capturó primero, informa ese pago', async () => {
      const id = await createOrder();
      app.approve(id);
      app.respondWith(({ path }) => {
        if (path.endsWith('/capture')) app.setCapture(id);
        return undefined;
      });

      expect(await app.gateway.findCharge(query(id))).toMatchObject({
        status: 'approved',
      });
    });

    it('sin respuesta al capturar queda incierto y luego se resuelve', async () => {
      const id = await createOrder();
      app.approve(id);
      app.respondWith(({ path }) => {
        if (!path.endsWith('/capture')) return undefined;
        app.setCapture(id);
        throw new TypeError('fetch failed');
      });
      expect(await app.gateway.findCharge(query(id))).toEqual({
        status: 'unknown',
      });

      app.respondWith();
      expect(await app.gateway.findCharge(query(id))).toMatchObject({
        status: 'approved',
      });
    });

    it('si rechaza la tarjeta, el cliente puede usar otra', async () => {
      const id = await createOrder();
      app.approve(id);
      app.respondWith(({ path }) =>
        path.endsWith('/capture')
          ? Response.json({}, { status: 422 })
          : undefined,
      );

      expect(await app.gateway.findCharge(query(id))).toEqual({
        status: 'pending',
      });
      expect(await app.gateway.closeCharge(query(id))).toEqual({
        status: 'closed',
      });
    });

    it('no cobra una aprobación que llega con el cobro vencido', async () => {
      const id = await createOrder();
      app.approve(id);
      app.advanceMinutes(10);

      expect(await app.gateway.findCharge(query(id))).toEqual({
        status: 'closed',
      });
      expect(app.callsTo('/capture')).toHaveLength(0);
    });

    it('al cerrar, cobra lo que el cliente ya había aprobado', async () => {
      const id = await createOrder();
      app.approve(id);

      expect(await app.gateway.closeCharge(query(id))).toMatchObject({
        status: 'approved',
      });
    });

    it.each([
      ['PENDING', 'pending'],
      ['DECLINED', 'rejected'],
      ['REFUNDED', 'closed'],
      ['ALGO_NUEVO', 'unknown'],
    ])('traduce una captura %s como %s', async (status, expected) => {
      const id = await createOrder();
      app.setCapture(id, status);

      expect((await app.gateway.findCharge(query(id))).status).toBe(expected);
      expect((await app.gateway.closeCharge(query(id))).status).toBe(expected);
    });
  });

  it('sin su código, el cobro nunca llegó al cliente', async () => {
    await createOrder();

    expect(await app.gateway.findCharge({ attemptId: 'attempt-1' })).toEqual({
      status: 'not-found',
    });
  });

  it('un reembolso en revisión queda pendiente', async () => {
    const chargeCode = await createOrder();
    app.setCapture(chargeCode);
    app.respondWith(({ path }) =>
      path.endsWith('/refund')
        ? Response.json({ id: 'R1', status: 'PENDING' }, { status: 201 })
        : undefined,
    );

    expect(
      await app.gateway.refund({ refundId: 'refund-1', chargeCode, amount }),
    ).toEqual({ status: 'pending' });
  });

  describe('avisos', () => {
    it('reconoce el cobro en los avisos de captura', async () => {
      const webhook = app.webhook('ORDER1', {
        id: 'WH-2',
        resource: { custom_id: 'attempt-1' },
      });

      expect(await app.gateway.readWebhook(webhook)).toEqual({
        status: 'valid',
        eventId: 'WH-2',
        attemptId: 'attempt-1',
      });
    });

    it('ignora los que no tratan de un cobro nuestro', async () => {
      const webhook = app.webhook('ORDER1', { resource: {} });

      expect(await app.gateway.readWebhook(webhook)).toEqual({
        status: 'ignored',
      });
    });

    it('rechaza todos si falta nuestro identificador o son ilegibles', async () => {
      const webhook = app.webhook(await createOrder());
      const invalid = { status: 'invalid-signature' };
      const { gateway } = createPaypal({ webhookId: undefined });

      expect(await gateway.readWebhook(webhook)).toEqual(invalid);
      expect(
        await app.gateway.readWebhook({
          ...webhook,
          rawBody: Buffer.from('{},"webhook_id":"otro"'),
        }),
      ).toEqual(invalid);
    });

    it('si no puede comprobar la firma, pide que lo repitan', async () => {
      const webhook = app.webhook(await createOrder());
      app.disconnect();

      await expect(app.gateway.readWebhook(webhook)).rejects.toMatchObject({
        status: 503,
      });
    });
  });
});
