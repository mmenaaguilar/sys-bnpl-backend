import { Money } from '../../../../kernel/money/money.js';
import {
  AttemptInProgressError,
  AttemptNotApprovedError,
  InvalidPaymentError,
  PaymentAlreadyPaidError,
} from './payment.errors.js';
import type { ChargeState } from './payment.model.js';
import { Payment } from './payment.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const now = new Date('2026-01-10T12:00:00Z');
const expiresAt = new Date('2026-01-10T12:10:00Z');

const approved = (amount = pen(75_00)): ChargeState => ({
  status: 'approved',
  gatewayCode: 'code',
  amount,
});

const create = () =>
  Payment.create({
    reference: 'installment:credit-1:1',
    customerId: 'customer-1',
    amount: pen(75_00),
    returnUrl: 'http://localhost/return',
  });

const start = (payment: Payment, id: string) =>
  payment.startAttempt({ id, method: 'simulated', startedAt: now, expiresAt });

const resolve = (
  payment: Payment,
  id: string,
  state: ChargeState,
  date = now,
) => payment.resolveAttempt(id, state, { now: date, refundId: `refund-${id}` });

describe('Payment', () => {
  it('rechaza un monto en cero o una referencia vacía', () => {
    const data = create().toData();

    expect(() => Payment.create({ ...data, amount: pen(0) })).toThrow(
      InvalidPaymentError,
    );
    expect(() => Payment.create({ ...data, reference: ' ' })).toThrow(
      InvalidPaymentError,
    );
  });

  it.each(['created', 'processing', 'uncertain'])(
    'con un intento %s no inicia otro ni cambia el monto',
    (status) => {
      const payment = create();
      start(payment, 'a');
      if (status !== 'created') {
        const state = status === 'processing' ? 'pending' : 'unknown';
        resolve(payment, 'a', { status: state });
      }

      expect(payment.openAttempt?.status).toBe(status);
      expect(() => start(payment, 'b')).toThrow(AttemptInProgressError);
      expect(() => payment.updateAmount(pen(80_00))).toThrow(
        AttemptInProgressError,
      );
    },
  );

  it('confirma una sola vez aunque se repita', () => {
    const payment = create();
    start(payment, 'a');

    expect(resolve(payment, 'a', approved()).confirmed).toMatchObject({
      reference: 'installment:credit-1:1',
      amount: pen(75_00),
    });
    expect(resolve(payment, 'a', approved())).toEqual({});
    expect(payment.status).toBe('paid');
    expect(() => start(payment, 'b')).toThrow(PaymentAlreadyPaidError);
  });

  it('un rechazo permite probar otra vez', () => {
    const payment = create();
    start(payment, 'a');
    resolve(payment, 'a', { status: 'rejected', reason: 'Sin fondos.' });
    start(payment, 'b');

    expect(payment.attempts.map(({ status }) => status)).toEqual([
      'rejected',
      'created',
    ]);
  });

  it('un monto alterado no paga y avisa una sola vez', () => {
    const payment = create();
    start(payment, 'a');

    expect(resolve(payment, 'a', approved(pen(1_00))).alert).toBeDefined();
    expect(resolve(payment, 'a', approved(pen(1_00)))).toEqual({});
    expect(payment.status).toBe('pending');
    expect(payment.openAttempt?.status).toBe('uncertain');
  });

  it('un cobro no encontrado solo se cierra cuando vence', () => {
    const payment = create();
    start(payment, 'a');

    resolve(payment, 'a', { status: 'not-found' });
    expect(payment.openAttempt).toBeDefined();
    resolve(payment, 'a', { status: 'not-found' }, expiresAt);
    expect(payment.openAttempt).toBeUndefined();
  });

  it('un cobro que llega tarde paga si nadie pagó antes', () => {
    const payment = create();
    start(payment, 'a');
    resolve(payment, 'a', { status: 'closed' });

    expect(resolve(payment, 'a', approved()).confirmed).toBeDefined();
    expect(payment.status).toBe('paid');
  });

  it('un segundo cobro se reembolsa completo, una sola vez', () => {
    const payment = create();
    start(payment, 'a');
    resolve(payment, 'a', { status: 'closed' });
    start(payment, 'b');
    resolve(payment, 'b', approved());

    const { confirmed, refund } = resolve(payment, 'a', approved());

    expect(confirmed).toBeUndefined();
    expect(refund?.toData()).toMatchObject({
      attemptId: 'a',
      kind: 'unapplied-charge',
      charge: pen(75_00),
    });
    expect(resolve(payment, 'a', approved())).toEqual({});
  });

  it('un cobro tardío con el monto anterior se reembolsa', () => {
    const payment = create();
    start(payment, 'a');
    resolve(payment, 'a', { status: 'closed' });
    payment.updateAmount(pen(80_00));

    const { confirmed, refund } = resolve(payment, 'a', approved());

    expect(confirmed).toBeUndefined();
    expect(refund?.toData().kind).toBe('unapplied-charge');
    expect(payment.status).toBe('pending');
  });

  it('reembolsa solo lo cobrado y una sola vez', () => {
    const payment = create();
    expect(() => payment.requestRefund('r', 'Devolución', now)).toThrow(
      AttemptNotApprovedError,
    );
    start(payment, 'a');
    resolve(payment, 'a', approved());

    const refund = payment.requestRefund('r', 'Devolución', now);
    expect(refund?.toData()).toMatchObject({
      kind: 'return',
      charge: pen(75_00),
      chargeCode: 'code',
    });
    expect(payment.requestRefund('r2', 'Devolución', now)).toBeUndefined();
  });

  it('se recupera igual a como se guardó', () => {
    const payment = create();
    start(payment, 'a');
    resolve(payment, 'a', approved());

    expect(Payment.restore(payment.toData()).toData()).toEqual(
      payment.toData(),
    );
  });
});
