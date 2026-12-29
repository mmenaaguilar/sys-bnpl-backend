import {
  chargeInput,
  createPayments,
  pen,
} from '../../../../../test/payments.fixture.js';
import { Money } from '../../../../kernel/money/money.js';

const request = { reference: chargeInput.reference, reason: 'Devolución' };

describe('ProcessRefunds', () => {
  let app: ReturnType<typeof createPayments>;

  beforeEach(() => {
    app = createPayments();
  });

  const payAndRefund = async (method = 'simulated') => {
    await app.startCharge.execute({ ...chargeInput, method });
    await app.payAndNotify(method === 'dollars' ? app.dollars : app.gateway);
    await app.requestRefund.execute(request);
  };
  const refund = async () =>
    (await app.refunds.findByReference(chargeInput.reference))[0]?.toData();

  it('reembolsa una sola vez y avisa a los demás módulos', async () => {
    await payAndRefund();
    await app.processRefunds.execute();
    await app.processRefunds.execute();

    expect((await refund())?.status).toBe('completed');
    expect(app.refunded).toHaveLength(1);
    expect(app.refunded[0]).toMatchObject({
      reference: chargeInput.reference,
      kind: 'return',
      amount: pen(75_00),
    });
  });

  it('devuelve en la moneda cobrada e informa el monto en soles', async () => {
    await payAndRefund('dollars');
    const send = vi.spyOn(app.dollars, 'refund');
    await app.processRefunds.execute();

    expect(send.mock.calls[0]?.[0].amount).toEqual(Money.of(20_00, 'USD'));
    expect(app.refunded[0]?.amount).toEqual(pen(75_00));
  });

  it('si se pierde la respuesta, reintenta sin devolver dos veces', async () => {
    await payAndRefund();
    app.gateway.simulate({ losesResponses: true });
    await app.processRefunds.execute();
    expect((await refund())?.status).toBe('failed');

    app.gateway.simulate({ rejectsRefunds: true });
    await app.processRefunds.execute();
    expect((await refund())?.status).toBe('completed');
    expect(app.refunded).toHaveLength(1);
  });

  it('después de 5 fallos avisa una vez al administrador y se detiene', async () => {
    await payAndRefund();
    app.gateway.simulate({ rejectsRefunds: true });
    const send = vi.spyOn(app.gateway, 'refund');
    for (let run = 0; run < 7; run++) await app.processRefunds.execute();

    expect(send).toHaveBeenCalledTimes(5);
    expect(app.notifications).toHaveLength(1);
  });

  it('reembolsa un cobro duplicado sin afectar al que pagó', async () => {
    await app.startCharge.execute(chargeInput);
    const lateCode = await app.lastCode();
    vi.spyOn(app.gateway, 'closeCharge').mockResolvedValue({
      status: 'closed',
    });
    await app.changePaymentMethod.execute({
      ...request,
      ...chargeInput,
      method: 'other',
    });
    await app.payAndNotify(app.other);

    app.gateway.pay(lateCode);
    await app.processWebhook.execute(
      'simulated',
      app.gateway.createWebhook(lateCode),
    );
    await app.processRefunds.execute();

    expect(app.confirmed).toHaveLength(1);
    expect(app.refunded).toHaveLength(1);
    expect(app.refunded[0]?.kind).toBe('unapplied-charge');
    expect((await refund())?.method).toBe('simulated');
  });
});
