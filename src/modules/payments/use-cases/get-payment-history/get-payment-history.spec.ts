import {
  chargeInput,
  createPayments,
} from '../../../../../test/payments.fixture.js';

describe('GetPaymentHistory', () => {
  let app: ReturnType<typeof createPayments>;

  beforeEach(async () => {
    app = createPayments();
    await app.startCharge.execute(chargeInput);
  });

  const history = (customerId = 'customer-1') =>
    app.getPaymentHistory.execute(chargeInput.reference, customerId);

  it('muestra intentos, avisos y reembolsos en orden', async () => {
    expect(await history()).toMatchObject({
      status: 'pending',
      hasOpenAttempt: true,
    });

    app.advanceMinutes(1);
    await app.payAndNotify();
    app.advanceMinutes(1);
    await app.requestRefund.execute({
      reference: chargeInput.reference,
      reason: 'Devolución',
    });

    const result = await history();
    expect(result).toMatchObject({ status: 'paid', hasOpenAttempt: false });
    expect(result?.entries.map(({ type }) => type)).toEqual([
      'attempt',
      'webhook',
      'refund',
    ]);
  });

  it('no muestra el pago de otro cliente', async () => {
    expect(await history('customer-2')).toBeUndefined();
  });
});
