import {
  chargeInput,
  createPayments,
} from '../../../../../test/payments.fixture.js';

describe('VerifyPendingAttempts', () => {
  let app: ReturnType<typeof createPayments>;

  beforeEach(() => {
    app = createPayments();
  });

  const status = async () => (await app.attempts()).at(-1)?.status;

  it('la pasarela no respondió pero cobró: confirma sin pedir otro pago', async () => {
    app.gateway.simulate({ losesResponses: true });
    await app.startCharge.execute(chargeInput);
    app.gateway.simulate();
    const [attempt] = await app.attempts();
    const created = await app.gateway.createCharge({
      attemptId: attempt?.id ?? '',
      amount: chargeInput.amount,
      returnUrl: chargeInput.returnUrl,
      expiresAt: new Date(),
    });
    if (created.status !== 'created') throw new Error(created.status);
    app.gateway.pay(created.gatewayCode);

    await app.verifyPendingAttempts.execute();
    await app.verifyPendingAttempts.execute();

    expect(await status()).toBe('approved');
    expect(app.confirmed).toHaveLength(1);
    expect(await app.attempts()).toHaveLength(1);
  });

  it('un aviso perdido se resuelve al vencer el plazo', async () => {
    await app.startCharge.execute(chargeInput);
    app.gateway.pay(await app.lastCode());

    await app.verifyPendingAttempts.execute();
    expect(await status()).toBe('processing');

    app.advanceMinutes(10);
    await app.verifyPendingAttempts.execute();
    expect(await status()).toBe('approved');
    expect(app.confirmed).toHaveLength(1);
  });

  describe('cuando el cliente vuelve', () => {
    const { reference, customerId } = chargeInput;
    const verifyNow = () =>
      app.verifyPendingAttempts.verifyNow(reference, customerId);

    beforeEach(async () => {
      await app.startCharge.execute(chargeInput);
    });

    it('confirma en el momento un pago cuyo aviso se perdió', async () => {
      app.gateway.pay(await app.lastCode());

      expect(await verifyNow()).toBe(true);
      expect(await status()).toBe('approved');
      expect(app.confirmed).toHaveLength(1);
    });

    it('si el aviso llega a la vez, el pago cuenta una sola vez', async () => {
      const code = await app.lastCode();
      app.gateway.pay(code);
      await Promise.all([
        verifyNow(),
        app.processWebhook.execute(
          'simulated',
          app.gateway.createWebhook(code),
        ),
        verifyNow(),
      ]);

      expect(await status()).toBe('approved');
      expect(app.confirmed).toHaveLength(1);
    });

    it('muestra un rechazo sin esperar el aviso', async () => {
      app.gateway.reject(await app.lastCode());
      await verifyNow();

      expect((await app.attempts()).at(-1)).toMatchObject({
        status: 'rejected',
        reason: 'Fondos insuficientes.',
      });
    });

    it('volver sin pagar deja abierto el mismo enlace', async () => {
      const before = await app.startCharge.execute(chargeInput);
      await verifyNow();

      expect(await app.startCharge.execute(chargeInput)).toEqual(before);
      expect(app.confirmed).toHaveLength(0);
    });

    it('si la pasarela no responde no cambia nada, y luego se resuelve', async () => {
      app.gateway.pay(await app.lastCode());
      app.gateway.simulate({ offline: true });
      await verifyNow();
      expect(await status()).toBe('processing');

      app.gateway.simulate();
      app.advanceMinutes(1);
      await verifyNow();
      expect(await status()).toBe('approved');
    });

    it('refrescar muchas veces consulta una vez cada 10 segundos', async () => {
      const find = vi.spyOn(app.gateway, 'findCharge');
      await Promise.all([verifyNow(), verifyNow(), verifyNow()]);
      expect(find).toHaveBeenCalledTimes(1);

      app.advanceMinutes(9.9 / 60);
      await verifyNow();
      expect(find).toHaveBeenCalledTimes(1);
      app.advanceMinutes(0.1 / 60);
      await verifyNow();
      expect(find).toHaveBeenCalledTimes(2);
    });

    it('cierra el enlace si ya venció y nadie pagó', async () => {
      app.advanceMinutes(10);
      await verifyNow();

      expect(await status()).toBe('closed');
    });

    it('nadie consulta el pago de otro, ni uno ya resuelto', async () => {
      const find = vi.spyOn(app.gateway, 'findCharge');
      const { verifyPendingAttempts } = app;
      expect(await verifyPendingAttempts.verifyNow(reference, 'otro')).toBe(
        false,
      );
      expect(await verifyPendingAttempts.verifyNow('otra', customerId)).toBe(
        false,
      );
      expect(find).not.toHaveBeenCalled();

      await app.payAndNotify();
      find.mockClear();
      expect(await verifyNow()).toBe(true);
      expect(find).not.toHaveBeenCalled();
    });
  });

  it('cierra un intento vencido que nadie pagó', async () => {
    await app.startCharge.execute(chargeInput);
    app.advanceMinutes(10);
    await app.verifyPendingAttempts.execute();

    expect(await status()).toBe('closed');
    expect(await app.startCharge.execute(chargeInput)).toMatchObject({
      status: 'ready',
    });
  });

  it('sigue incierto mientras la pasarela no responda', async () => {
    app.gateway.simulate({ offline: true });
    await app.startCharge.execute(chargeInput);
    app.advanceMinutes(60);
    await app.verifyPendingAttempts.execute();
    expect(await status()).toBe('uncertain');

    app.gateway.simulate();
    await app.verifyPendingAttempts.execute();
    expect(await status()).toBe('closed');
  });

  it('el fallo de un intento no detiene los demás', async () => {
    await app.startCharge.execute({
      ...chargeInput,
      reference: 'first',
      method: 'other',
    });
    await app.startCharge.execute(chargeInput);
    vi.spyOn(app.other, 'closeCharge').mockRejectedValue(new Error('fallo'));
    app.advanceMinutes(10);
    await app.verifyPendingAttempts.execute();

    expect(await status()).toBe('closed');
  });
});
