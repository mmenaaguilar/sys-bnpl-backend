import {
  chargeInput,
  createPayments,
  pen,
} from '../../../../../test/payments.fixture.js';
import {
  AttemptNotApprovedError,
  PaymentNotFoundError,
} from '../../domain/payment/payment.errors.js';

const request = { reference: chargeInput.reference, reason: 'Devolución' };

describe('RequestRefund', () => {
  let app: ReturnType<typeof createPayments>;

  beforeEach(async () => {
    app = createPayments();
    await app.startCharge.execute(chargeInput);
  });

  const requested = () => app.refunds.findByReference(chargeInput.reference);

  it('pide un solo reembolso completo aunque se repita', async () => {
    await app.payAndNotify();
    await app.requestRefund.execute(request);
    await app.requestRefund.execute(request);

    const refunds = await requested();
    expect(refunds).toHaveLength(1);
    expect(refunds[0]?.toData()).toMatchObject({
      status: 'requested',
      charge: pen(75_00),
      method: 'simulated',
    });
  });

  it('se deshace si falla la operación que lo contiene', async () => {
    await app.payAndNotify();
    const failing = app.unitOfWork.run(async () => {
      await app.requestRefund.execute(request);
      throw new Error('fallo');
    });

    await expect(failing).rejects.toThrow('fallo');
    expect(await requested()).toHaveLength(0);
    await app.requestRefund.execute(request);
    expect(await requested()).toHaveLength(1);
  });

  it('rechaza un pago sin cobrar o inexistente', async () => {
    await expect(app.requestRefund.execute(request)).rejects.toThrow(
      AttemptNotApprovedError,
    );
    await expect(
      app.requestRefund.execute({ ...request, reference: 'x' }),
    ).rejects.toThrow(PaymentNotFoundError);
  });
});
