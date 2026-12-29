import { Logger } from '@nestjs/common';
import { createStripe } from '../../../../../test/stripe.fixture.js';
import { Money } from '../../../../kernel/money/money.js';

const amount = Money.of(75_05, 'PEN');

describe('StripeGateway', () => {
  let app: ReturnType<typeof createStripe>;

  beforeEach(() => {
    Logger.overrideLogger(false);
    app = createStripe();
  });

  const create = () =>
    app.gateway.createCharge({
      attemptId: 'attempt-1',
      amount,
      returnUrl: 'http://localhost:4200/credits/1',
      expiresAt: new Date('2026-01-10T12:10:00Z'),
    });
  const createSession = async () => {
    const creation = await create();
    if (creation.status !== 'created') throw new Error(creation.status);
    return creation.gatewayCode;
  };
  const query = (gatewayCode: string) => ({
    attemptId: 'attempt-1',
    gatewayCode,
  });

  it('no acepta una clave que mueva dinero real', () => {
    expect(() => createStripe({ secretKey: 'sk_live_clave' })).toThrow(
      'clave de prueba',
    );
  });

  it('pide el cobro en soles y sin duplicados', async () => {
    await create();

    const [call] = app.calls;
    expect(call?.headers.get('Idempotency-Key')).toBe('attempt-1');
    expect(call?.headers.get('Authorization')).toBe('Bearer sk_test_clave');
    expect(Object.fromEntries(call?.fields ?? [])).toMatchObject({
      mode: 'payment',
      client_reference_id: 'attempt-1',
      'allowed_payment_method_types[0]': 'card',
      'line_items[0][price_data][currency]': 'pen',
      'line_items[0][price_data][unit_amount]': '7505',
      expires_at: String(Date.parse('2026-01-10T12:40:00Z') / 1000),
    });
  });

  it.each([
    [400, 'rejected'],
    [401, 'rejected'],
    [402, 'rejected'],
    [409, 'unknown'],
    [429, 'unknown'],
    [500, 'unknown'],
  ])('al crear, un error %i es %s', async (status, expected) => {
    app.respondWith(() => Response.json({}, { status }));

    expect((await create()).status).toBe(expected);
  });

  it.each([
    [{ status: 'complete', payment_status: 'unpaid' }, 'pending'],
    [{ status: 'expired' }, 'closed'],
    [{ status: 'algo-nuevo' }, 'unknown'],
    [
      { status: 'complete', payment_status: 'paid', currency: 'usd' },
      'unknown',
    ],
  ])('traduce la sesión %o como %s', async (change, expected) => {
    const id = await createSession();
    app.update(id, change);

    expect((await app.gateway.findCharge(query(id))).status).toBe(expected);
  });

  it('al cerrar una sesión ya pagada, informa el pago', async () => {
    const id = await createSession();
    app.pay(id);

    expect(await app.gateway.closeCharge(query(id))).toEqual({
      status: 'approved',
      gatewayCode: id,
      amount,
    });
  });

  it('sin su código, el cobro nunca llegó al cliente', async () => {
    await createSession();
    const missing = { status: 'not-found' };

    expect(await app.gateway.findCharge({ attemptId: 'attempt-1' })).toEqual(
      missing,
    );
    expect(await app.gateway.closeCharge({ attemptId: 'attempt-1' })).toEqual(
      missing,
    );
  });

  describe('reembolsos', () => {
    const refund = (chargeCode: string, refundId = 'refund-1') =>
      app.gateway.refund({ refundId, chargeCode, amount });

    it('no devuelve dos veces aunque se pida con otra clave', async () => {
      const id = await createSession();
      app.pay(id);
      const completed = { status: 'completed', refundCode: 're_1' };

      expect(await refund(id)).toEqual(completed);
      expect(await refund(id, 'refund-2')).toEqual(completed);
      expect(app.refunds).toHaveLength(1);
    });

    it('si uno falla después, el reintento crea otro', async () => {
      const id = await createSession();
      app.pay(id);
      app.refunds.push({ id: 're_0', status: 'failed', payment: `pi_${id}` });

      expect(await refund(id)).toMatchObject({ status: 'completed' });
      expect(app.calls.at(-1)?.headers.get('Idempotency-Key')).toBe(
        'refund-1:1',
      );
    });

    it('queda pendiente mientras Stripe lo procesa', async () => {
      const id = await createSession();
      app.pay(id);
      app.refunds.push({ id: 're_1', status: 'pending', payment: `pi_${id}` });

      expect(await refund(id)).toEqual({ status: 'pending' });
    });

    it('rechaza devolver lo que no se pagó', async () => {
      expect(await refund(await createSession())).toMatchObject({
        status: 'rejected',
      });
    });
  });

  describe('avisos', () => {
    const invalid = { status: 'invalid-signature' };

    it('ignora los que no tratan de un cobro nuestro', async () => {
      const id = await createSession();
      const ignored = { status: 'ignored' };

      for (const change of [{ type: 'charge.updated' }, { data: {} }]) {
        expect(await app.gateway.readWebhook(app.webhook(id, change))).toEqual(
          ignored,
        );
      }
    });

    it('rechaza un aviso firmado hace más de cinco minutos', async () => {
      const id = await createSession();

      expect(
        await app.gateway.readWebhook(app.webhook(id, {}, 300)),
      ).toMatchObject({ status: 'valid' });
      expect(await app.gateway.readWebhook(app.webhook(id, {}, 301))).toEqual(
        invalid,
      );
    });

    it('rechaza todos si falta el secreto o la firma', async () => {
      const webhook = app.webhook(await createSession());
      const { gateway } = createStripe({ webhookSecret: undefined });

      expect(await gateway.readWebhook(webhook)).toEqual(invalid);
      expect(
        await app.gateway.readWebhook({ ...webhook, headers: {} }),
      ).toEqual(invalid);
    });
  });
});
