import {
  chargeInput,
  createPayments,
} from '../../../../../test/payments.fixture.js';
import { PaymentNotFoundError } from '../../domain/payment/payment.errors.js';

const change = {
  reference: chargeInput.reference,
  customerId: chargeInput.customerId,
  method: 'other',
};

describe('ChangePaymentMethod', () => {
  let app: ReturnType<typeof createPayments>;

  beforeEach(async () => {
    app = createPayments();
    await app.startCharge.execute(chargeInput);
  });

  const statuses = async () =>
    (await app.attempts()).map(({ method, status }) => [method, status]);

  it('cierra el intento anterior y abre otro', async () => {
    expect(await app.changePaymentMethod.execute(change)).toMatchObject({
      status: 'ready',
    });
    expect(await statuses()).toEqual([
      ['simulated', 'closed'],
      ['other', 'processing'],
    ]);
  });

  it('si el anterior ya cobró, lo confirma y no abre otro', async () => {
    app.gateway.pay(await app.lastCode());

    expect(await app.changePaymentMethod.execute(change)).toEqual({
      status: 'paid',
    });
    expect(await statuses()).toEqual([['simulated', 'approved']]);
    expect(app.confirmed).toHaveLength(1);
  });

  it('si la pasarela anterior no responde, espera', async () => {
    app.gateway.simulate({ offline: true });

    expect(await app.changePaymentMethod.execute(change)).toEqual({
      status: 'uncertain',
    });
    expect(await statuses()).toEqual([['simulated', 'uncertain']]);
  });

  it('un cliente no puede cambiar el pago de otro', async () => {
    await expect(
      app.changePaymentMethod.execute({ ...change, customerId: 'customer-2' }),
    ).rejects.toThrow(PaymentNotFoundError);
    expect(await statuses()).toEqual([['simulated', 'processing']]);
  });
});
