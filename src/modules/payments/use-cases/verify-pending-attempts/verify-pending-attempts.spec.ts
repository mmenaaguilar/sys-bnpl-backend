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
