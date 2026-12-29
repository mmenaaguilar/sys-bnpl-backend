import {
  chargeInput,
  createPayments,
  pen,
} from '../../../../../test/payments.fixture.js';
import { Money } from '../../../../kernel/money/money.js';
import {
  AttemptInProgressError,
  PaymentNotFoundError,
  UnsupportedPaymentMethodError,
} from '../../domain/payment/payment.errors.js';

describe('StartCharge', () => {
  let app: ReturnType<typeof createPayments>;

  beforeEach(() => {
    app = createPayments();
  });

  it('crea el cobro y devuelve el enlace, válido por 10 minutos', async () => {
    const outcome = await app.startCharge.execute(chargeInput);

    expect(outcome).toEqual({
      status: 'ready',
      paymentUrl: expect.stringContaining(await app.lastCode()),
      expiresAt: new Date('2026-01-10T12:10:00Z'),
    });
  });

  it('repetirlo devuelve el mismo enlace sin otro intento', async () => {
    const first = await app.startCharge.execute(chargeInput);

    expect(await app.startCharge.execute(chargeInput)).toEqual(first);
    expect(await app.attempts()).toHaveLength(1);
  });

  it('dos peticiones simultáneas crean un solo intento', async () => {
    await Promise.all([
      app.startCharge.execute(chargeInput),
      app.startCharge.execute(chargeInput),
    ]);

    expect(await app.attempts()).toHaveLength(1);
  });

  it('guarda el intento antes de llamar a la pasarela', async () => {
    let saved = 0;
    const createCharge = app.gateway.createCharge.bind(app.gateway);
    vi.spyOn(app.gateway, 'createCharge').mockImplementation(
      async (request) => {
        saved = (await app.attempts()).length;
        return createCharge(request);
      },
    );
    await app.startCharge.execute(chargeInput);

    expect(saved).toBe(1);
  });

  it('si la pasarela no responde queda incierto y no pide otro pago', async () => {
    app.gateway.simulate({ losesResponses: true });

    expect(await app.startCharge.execute(chargeInput)).toEqual({
      status: 'uncertain',
    });
    expect(await app.startCharge.execute(chargeInput)).toEqual({
      status: 'uncertain',
    });
    expect(await app.attempts()).toHaveLength(1);
  });

  it('un rechazo permite intentarlo otra vez con el monto actual', async () => {
    app.gateway.simulate({ rejectsCharges: true });
    expect(await app.startCharge.execute(chargeInput)).toMatchObject({
      status: 'rejected',
    });

    app.gateway.simulate();
    await app.startCharge.execute({ ...chargeInput, amount: pen(80_00) });
    expect((await app.attempts()).map(({ charge }) => charge)).toEqual([
      pen(75_00),
      pen(80_00),
    ]);
  });

  it('cobra en dólares y conserva la deuda en soles', async () => {
    await app.startCharge.execute({ ...chargeInput, method: 'dollars' });
    const [attempt] = await app.attempts();
    expect(attempt).toMatchObject({
      amount: pen(75_00),
      charge: Money.of(20_00, 'USD'),
      exchangeRate: { value: 3_7500 },
    });

    await app.payAndNotify(app.dollars);
    expect(app.confirmed.map(({ amount }) => amount)).toEqual([pen(75_00)]);
  });

  it('un pago cobrado no se vuelve a cobrar', async () => {
    await app.startCharge.execute(chargeInput);
    await app.payAndNotify();

    expect(await app.startCharge.execute(chargeInput)).toEqual({
      status: 'paid',
    });
  });

  it('rechaza otro medio con un intento abierto, otro cliente y un medio inexistente', async () => {
    await app.startCharge.execute(chargeInput);

    await expect(
      app.startCharge.execute({ ...chargeInput, method: 'other' }),
    ).rejects.toThrow(AttemptInProgressError);
    await expect(
      app.startCharge.execute({ ...chargeInput, customerId: 'customer-2' }),
    ).rejects.toThrow(PaymentNotFoundError);
    await expect(
      app.startCharge.execute({ ...chargeInput, method: 'cash' }),
    ).rejects.toThrow(UnsupportedPaymentMethodError);
  });
});
