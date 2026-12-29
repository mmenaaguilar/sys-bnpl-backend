import {
  chargeInput,
  createPayments,
  pen,
} from '../../../../../test/payments.fixture.js';

describe('ProcessWebhook', () => {
  let app: ReturnType<typeof createPayments>;
  let code: string;

  beforeEach(async () => {
    app = createPayments();
    await app.startCharge.execute(chargeInput);
    code = await app.lastCode();
  });

  const send = () =>
    app.processWebhook.execute('simulated', app.gateway.createWebhook(code));

  it('el mismo aviso 5 veces confirma el pago una sola vez', async () => {
    app.gateway.pay(code);
    const results = await Promise.all([send(), send(), send()]);
    results.push(await send(), await send());

    expect(results.toSorted()).toEqual([
      'processed',
      'repeated',
      'repeated',
      'repeated',
      'repeated',
    ]);
    expect(app.confirmed).toHaveLength(1);
    expect(app.confirmed[0]).toMatchObject({
      reference: chargeInput.reference,
      customerId: 'customer-1',
      method: 'simulated',
      amount: pen(75_00),
    });
  });

  it('una firma inválida no cambia nada', async () => {
    app.gateway.pay(code);
    const { rawBody } = app.gateway.createWebhook(code);

    expect(
      await app.processWebhook.execute('simulated', { headers: {}, rawBody }),
    ).toBe('invalid-signature');
    expect(app.confirmed).toHaveLength(0);
  });

  it('un monto alterado no paga y avisa al administrador', async () => {
    app.gateway.pay(code, pen(1_00));

    expect(await send()).toBe('processed');
    expect(app.confirmed).toHaveLength(0);
    expect(app.notifications).toHaveLength(1);
  });

  it('un rechazo se registra y permite otro intento', async () => {
    app.gateway.reject(code);
    await send();

    expect((await app.attempts())[0]).toMatchObject({
      status: 'rejected',
      reason: 'Fondos insuficientes.',
    });
    expect(await app.startCharge.execute(chargeInput)).toMatchObject({
      status: 'ready',
    });
  });

  it('si la pasarela no responde, el aviso se puede repetir', async () => {
    app.gateway.pay(code);
    app.gateway.simulate({ offline: true });
    expect(await send()).toBe('retry-later');

    app.gateway.simulate();
    expect(await send()).toBe('processed');
    expect(app.confirmed).toHaveLength(1);
  });

  it('ignora un cobro desconocido', async () => {
    const creation = await app.gateway.createCharge({
      attemptId: 'unknown',
      amount: pen(1_00),
      returnUrl: chargeInput.returnUrl,
      expiresAt: new Date(),
    });
    if (creation.status !== 'created') throw new Error(creation.status);

    expect(
      await app.processWebhook.execute(
        'simulated',
        app.gateway.createWebhook(creation.gatewayCode),
      ),
    ).toBe('ignored');
  });
});
