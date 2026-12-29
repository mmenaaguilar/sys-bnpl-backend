import { Money } from '../../../../kernel/money/money.js';
import { InvalidRefundStateError } from './refund.errors.js';
import { Refund } from './refund.js';

const create = () =>
  Refund.request({
    id: 'refund-1',
    reference: 'installment:credit-1:1',
    attemptId: 'a',
    method: 'simulated',
    chargeCode: 'code',
    charge: Money.of(75_00, 'PEN'),
    amount: Money.of(75_00, 'PEN'),
    kind: 'return',
    reason: 'Devolución',
    requestedAt: new Date('2026-01-10T12:00:00Z'),
  });

describe('Refund', () => {
  it('se envía y se completa', () => {
    const refund = create();
    refund.send();
    refund.complete('refund-code');

    expect(refund.toData()).toMatchObject({
      status: 'completed',
      refundCode: 'refund-code',
    });
    expect(refund.canBeSent(5)).toBe(false);
    expect(() => refund.send()).toThrow(InvalidRefundStateError);
  });

  it('se reintenta hasta el máximo de fallos', () => {
    const refund = create();
    refund.send();
    refund.fail('Sin respuesta');
    expect(refund.canBeSent(2)).toBe(true);

    refund.retry();
    refund.send();
    refund.fail('Sin respuesta');
    expect(refund.canBeSent(2)).toBe(false);
    expect(refund.hasFailedFor(2)).toBe(true);
  });

  it('no se completa ni falla sin haberse enviado', () => {
    expect(() => create().complete('code')).toThrow(InvalidRefundStateError);
    expect(() => create().fail('x')).toThrow(InvalidRefundStateError);
    expect(() => create().retry()).toThrow(InvalidRefundStateError);
  });
});
