import { Money } from '../../../../kernel/money/money.js';
import {
  InstallmentNotPayableError,
  InvalidCreditError,
  InvalidCreditStateError,
} from './credit.errors.js';
import {
  Credit,
  installmentReference,
  parseInstallmentReference,
} from './credit.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const createdAt = new Date('2026-01-10T15:00:00Z');
const afterDays = (days: number) =>
  new Date(createdAt.getTime() + days * 86_400_000);

const create = (total = pen(300_00), installmentDueDays = [0, 15, 30, 45]) =>
  Credit.create({
    id: 'credit-1',
    customerId: 'customer-1',
    merchantId: 'store-1',
    merchantName: 'Tienda',
    orderId: 'order-1',
    description: 'Zapatillas',
    total,
    terms: {
      installmentDueDays,
      lateFeePerInstallment: pen(5_00),
      maxLateFeePerCredit: pen(15_00),
      writeOffAfterDays: 60,
    },
    createdAt,
  });
const createActive = () => {
  const credit = create();
  credit.payInstallment(1, pen(75_00), createdAt);
  return credit;
};
const statuses = (credit: Credit) =>
  credit.installments.map(({ status }) => status);

describe('Credit', () => {
  it('S/ 100 en 3 cuotas suma exactamente S/ 100', () => {
    const amounts = create(pen(100_00), [0, 15, 30]).installments.map(
      ({ amount }) => amount.cents,
    );

    expect(amounts).toEqual([33_33, 33_33, 33_34]);
  });

  it('cada cuota vence al terminar el día en Perú', () => {
    expect(create().installments.map(({ dueAt }) => dueAt)).toEqual([
      new Date('2026-01-11T04:59:59.999Z'),
      new Date('2026-01-26T04:59:59.999Z'),
      new Date('2026-02-10T04:59:59.999Z'),
      new Date('2026-02-25T04:59:59.999Z'),
    ]);
  });

  it('rechaza un monto que no alcanza para todas las cuotas', () => {
    expect(() => create(pen(3))).toThrow(InvalidCreditError);
  });

  it('se activa solo con la primera cuota', () => {
    const credit = create();
    expect(() => credit.payInstallment(2, pen(75_00), createdAt)).toThrow(
      InvalidCreditStateError,
    );

    expect(credit.payInstallment(1, pen(75_00), createdAt)).toEqual({
      principal: pen(75_00),
      lateFee: pen(0),
      activated: true,
      recovered: false,
    });
    expect(credit.status).toBe('active');
    expect(credit.outstandingBalance()).toEqual(pen(225_00));
  });

  it('pagar la última deja saldo cero, y pagarla otra vez falla', () => {
    const credit = createActive();
    for (const number of [2, 3, 4]) {
      credit.payInstallment(number, pen(75_00), createdAt);
    }

    expect(credit.status).toBe('paid');
    expect(credit.outstandingBalance()).toEqual(pen(0));
    expect(() => credit.payInstallment(4, pen(75_00), createdAt)).toThrow(
      InstallmentNotPayableError,
    );
    expect(() => credit.installmentAmount(4)).toThrow(
      InstallmentNotPayableError,
    );
  });

  it('las cuotas se cobran en orden', () => {
    const credit = createActive();

    expect(credit.installmentAmount(2)).toEqual(pen(75_00));
    expect(() => credit.installmentAmount(3)).toThrow('la 2');
  });

  it('rechaza un pago menor o mayor que lo debido', () => {
    const credit = createActive();

    for (const cents of [74_99, 75_01]) {
      expect(() => credit.payInstallment(2, pen(cents), createdAt)).toThrow(
        InstallmentNotPayableError,
      );
    }
  });

  it('agrega S/ 5 por cuota vencida, una sola vez', () => {
    const credit = createActive();
    expect(credit.updateOverdue(afterDays(15))).toBe(false);
    expect(credit.updateOverdue(afterDays(16))).toBe(true);
    expect(credit.updateOverdue(afterDays(17))).toBe(false);

    expect(credit.status).toBe('overdue');
    expect(credit.isUpToDate()).toBe(false);
    expect(credit.installmentAmount(2)).toEqual(pen(80_00));
    expect(credit.overdueBalance()).toEqual(pen(80_00));
  });

  it('la mora no supera S/ 15 por crédito', () => {
    const credit = create(pen(500_00), [0, 5, 10, 15, 20]);
    credit.payInstallment(1, pen(100_00), createdAt);
    credit.updateOverdue(afterDays(30));

    expect(credit.installments.map(({ lateFee }) => lateFee.cents)).toEqual([
      0, 5_00, 5_00, 5_00, 0,
    ]);
  });

  it('un crédito sin iniciar no genera mora', () => {
    const credit = create();

    expect(credit.updateOverdue(afterDays(60))).toBe(false);
    expect(credit.status).toBe('pending');
  });

  it('respeta la mora que vio el cliente al pagar', () => {
    const credit = createActive();
    credit.updateOverdue(afterDays(16));

    expect(credit.payInstallment(2, pen(75_00), afterDays(16)).lateFee).toEqual(
      pen(0),
    );
    expect(credit.status).toBe('active');
  });

  it('sigue en mora mientras quede otra cuota vencida', () => {
    const credit = createActive();
    credit.updateOverdue(afterDays(31));

    credit.payInstallment(2, pen(80_00), afterDays(31));
    expect(credit.status).toBe('overdue');
    credit.payInstallment(3, pen(80_00), afterDays(31));
    expect(credit.status).toBe('active');
  });

  it('a los 60 días de atraso se da por perdido, y aún se puede pagar', () => {
    const credit = createActive();
    credit.updateOverdue(afterDays(74));
    expect(credit.writeOff(afterDays(74))).toBeUndefined();
    expect(credit.writeOff(afterDays(75))).toEqual(pen(225_00));
    expect(credit.writeOff(afterDays(76))).toBeUndefined();

    expect(credit.payInstallment(2, pen(80_00), afterDays(80))).toMatchObject({
      principal: pen(75_00),
      lateFee: pen(5_00),
      recovered: true,
    });
    expect(credit.status).toBe('written-off');
    credit.payInstallment(3, pen(80_00), afterDays(80));
    credit.payInstallment(4, pen(80_00), afterDays(80));
    expect(credit.status).toBe('paid');
  });

  it('una devolución anula lo pendiente e indica qué reembolsar', () => {
    const credit = createActive();
    credit.updateOverdue(afterDays(16));
    credit.payInstallment(2, pen(80_00), afterDays(16));

    expect(credit.returnPurchase(afterDays(17))).toEqual({
      paidInstallments: [1, 2],
      paidPrincipal: pen(150_00),
      paidLateFees: pen(5_00),
      unpaidPrincipal: pen(150_00),
    });
    expect(statuses(credit)).toEqual([
      'paid',
      'paid',
      'cancelled',
      'cancelled',
    ]);
    expect(credit.outstandingBalance()).toEqual(pen(0));
    expect(credit.isClosed()).toBe(true);
    expect(() => credit.returnPurchase(afterDays(17))).toThrow(
      InvalidCreditStateError,
    );
  });

  it('solo se anula si nunca se activó', () => {
    expect(() => createActive().cancel(createdAt)).toThrow(
      InvalidCreditStateError,
    );
    const credit = create();
    credit.cancel(createdAt);

    expect(() => credit.returnPurchase(createdAt)).toThrow(
      InvalidCreditStateError,
    );
    expect(() => credit.payInstallment(1, pen(75_00), createdAt)).toThrow(
      InvalidCreditStateError,
    );
    expect(() => credit.installmentAmount(1)).toThrow(
      InstallmentNotPayableError,
    );
  });

  it('recuerda 3 días antes, el mismo día y tras el atraso, sin repetir', () => {
    const credit = createActive();
    const kinds = (days: number) =>
      credit.takeReminders(afterDays(days), 3).map(({ kind }) => kind);

    expect(kinds(11)).toEqual([]);
    expect(kinds(12)).toEqual(['upcoming']);
    expect(kinds(13)).toEqual([]);
    expect(kinds(15)).toEqual(['due-today']);
    expect(kinds(16)).toEqual(['overdue']);
    expect(kinds(17)).toEqual([]);
  });

  it('se recupera igual a como se guardó', () => {
    const credit = createActive();
    credit.updateOverdue(afterDays(16));

    expect(Credit.restore(credit.toData()).toData()).toEqual(credit.toData());
  });

  it('reconoce la referencia de una cuota', () => {
    expect(
      parseInstallmentReference(installmentReference('credit-1', 2)),
    ).toEqual({ creditId: 'credit-1', number: 2 });
    expect(parseInstallmentReference('otra')).toBeUndefined();
  });
});
