import { createCredits, pen, STORE } from '../../../test/credits.fixture.js';
import { AccountingService } from '../accounting/index.js';
import { MerchantsService } from '../merchants/index.js';
import { StartCharge } from '../payments/index.js';
import { PurchaseRejectedError, RiskService } from '../risk/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from './contracts/credit-repository.interface.js';
import {
  CreditNotFoundError,
  InstallmentNotPayableError,
  OrderNotAvailableError,
  PaymentInProgressError,
  TermsNotAcceptedError,
} from './domain/credit/credit.errors.js';
import { ApplyInstallmentPayment } from './use-cases/apply-installment-payment/apply-installment-payment.js';
import { GetPortfolio } from './use-cases/get-portfolio/get-portfolio.js';
import { RequestCredit } from './use-cases/request-credit/request-credit.js';
import { RequestReturn } from './use-cases/request-return/request-return.js';

describe('Recorrido de una compra en cuotas', () => {
  let t: Awaited<ReturnType<typeof createCredits>>;

  beforeEach(async () => {
    t = await createCredits();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await t.close();
  });

  const orderStatus = async (orderId: string) =>
    (await t.merchants.getOrder(orderId))?.status;
  const assess = (cents = 1_00) =>
    t.app.get(RiskService).assess('ana', pen(cents));
  const requestReturn = (orderId: string, merchantId = STORE) =>
    t.app.get(RequestReturn).execute(merchantId, orderId);

  it('muestra las condiciones sin reservar nada', async () => {
    const orderId = await t.registerOrder();
    const quote = await t.app.get(RequestCredit).quote('ana', orderId);

    expect(quote.installments.map(({ amount }) => amount.cents)).toEqual([
      75_00, 75_00, 75_00, 75_00,
    ]);
    expect(quote.assessment.approved).toBe(true);
    expect((await assess(300_00)).approved).toBe(true);
  });

  it('una compra completa: la tienda cobra y la deuda llega a cero', async () => {
    const { orderId, creditId } = await t.requestCredit();
    expect(await orderStatus(orderId)).toBe('pending');
    expect(await t.balances()).toEqual({});

    await t.payInstallment(creditId, 1);
    expect(await orderStatus(orderId)).toBe('approved');
    expect((await t.creditOf(creditId)).status).toBe('active');
    expect(await t.balances()).toEqual({
      'installments-receivable': 225_00,
      'commission-income': -24_00,
      cash: 75_00 - 276_00,
    });

    for (const number of [2, 3, 4]) await t.payInstallment(creditId, number);
    expect(await t.creditOf(creditId)).toMatchObject({
      status: 'paid',
      outstandingBalance: pen(0),
    });
    expect(await t.balances()).toEqual({
      'commission-income': -24_00,
      cash: 24_00,
    });
    expect((await assess(300_00)).approved).toBe(true);
  });

  const payAll = async (creditId: string) => {
    for (const number of [1, 2, 3, 4]) await t.payInstallment(creditId, number);
  };

  const profile = () => t.app.get(RiskService).getProfile('ana');

  it('cumplir una compra permite tener dos a la vez con el mismo cupo', async () => {
    await payAll((await t.requestCredit()).creditId);
    expect(await profile()).toMatchObject({
      points: 30,
      maxActivePurchases: 2,
      creditLimit: pen(300_00),
    });
    await t.requestCredit('ana', 150_00);
    await expect(t.requestCredit('ana', 150_01)).rejects.toThrow('límite');
    await t.requestCredit('ana', 100_00);

    expect(await assess(50_00)).toMatchObject({
      reason: 'too-many-active-purchases',
      availableLimit: pen(50_00),
    });
  });

  it('pagar mucho en un día no sube el cupo; a los 60 días sube un nivel', async () => {
    for (let time = 0; time < 4; time++) {
      await payAll((await t.requestCredit()).creditId);
    }
    expect(await profile()).toMatchObject({
      points: 120,
      creditLimit: pen(300_00),
    });

    t.advanceDays(60);
    await t.requestCredit('ana', 400_00);
    expect((await profile()).creditLimit).toEqual(pen(400_00));
  });

  it('un atraso resta puntos una sola vez y esa compra no los da', async () => {
    await payAll((await t.requestCredit()).creditId);
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    t.advanceDays(16);
    await t.runJobs();
    await t.runJobs();
    for (const number of [2, 3, 4]) await t.payInstallment(creditId, number);

    expect((await t.creditOf(creditId)).status).toBe('paid');
    const { points, movements } = await profile();
    expect(points).toBe(20);
    expect(movements[0]).toMatchObject({
      type: 'late',
      purchaseId: creditId,
      installment: 2,
      points: -10,
    });
  });

  it('una pérdida deja al cliente sin puntos', async () => {
    for (let time = 0; time < 3; time++) {
      await payAll((await t.requestCredit()).creditId);
    }
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    for (const days of [16, 15, 44]) {
      t.advanceDays(days);
      await t.runJobs();
    }

    expect((await t.creditOf(creditId)).status).toBe('written-off');
    expect(await profile()).toMatchObject({
      points: 0,
      creditLimit: pen(300_00),
      maxActivePurchases: 1,
      restriction: 'blocked',
    });
  });

  it('devolver una compra cumplida quita sus puntos una sola vez', async () => {
    const { orderId, creditId } = await t.requestCredit();
    await payAll(creditId);
    await payAll((await t.requestCredit('ana', 200_00)).creditId);
    await requestReturn(orderId);
    await requestReturn(orderId);

    expect((await profile()).points).toBe(20);
  });

  it('si falla el último pago no da puntos, y al recuperarlo sí', async () => {
    const { creditId } = await t.requestCredit();
    for (const number of [1, 2, 3]) await t.payInstallment(creditId, number);
    vi.spyOn(t.app.get(AccountingService), 'record').mockRejectedValueOnce(
      new Error('fallo'),
    );
    await t.payInstallment(creditId, 4);
    expect((await profile()).points).toBe(0);

    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('paid');
    expect((await profile()).points).toBe(30);
  });

  it('repetir la solicitud devuelve el mismo crédito', async () => {
    const orderId = await t.registerOrder();
    const input = { customerId: 'ana', orderId, acceptsTerms: true };
    const request = t.app.get(RequestCredit);
    const [first, second] = await Promise.all([
      request.execute(input),
      request.execute(input),
    ]);

    expect(second).toBe(first);
    await expect(
      request.execute({ ...input, customerId: 'luis' }),
    ).rejects.toThrow(OrderNotAvailableError);
  });

  it('exige aceptar las condiciones y respeta la evaluación', async () => {
    const orderId = await t.registerOrder();
    await expect(
      t.app
        .get(RequestCredit)
        .execute({ customerId: 'ana', orderId, acceptsTerms: false }),
    ).rejects.toThrow(TermsNotAcceptedError);

    await expect(t.requestCredit('ana', 300_01)).rejects.toThrow(
      PurchaseRejectedError,
    );
    await t.requestCredit('ana', 100_00);
    await expect(t.requestCredit('ana', 100_00)).rejects.toThrow(
      PurchaseRejectedError,
    );
  });

  it('el mismo aviso 5 veces paga la cuota una sola vez', async () => {
    const { creditId } = await t.requestCredit();
    const code = await t.payInstallment(creditId, 1);
    for (let time = 0; time < 4; time++) await t.sendWebhook(code);

    expect((await t.creditOf(creditId)).outstandingBalance).toEqual(
      pen(225_00),
    );
    expect(await t.merchants.getSettlements(STORE)).toHaveLength(1);
  });

  it('nadie ve ni paga el crédito de otro', async () => {
    const { creditId } = await t.requestCredit();

    await expect(t.openPayment(creditId, 1, 'luis')).rejects.toThrow(
      CreditNotFoundError,
    );
    await expect(t.creditOf(creditId, 'luis')).rejects.toThrow('no existe');
  });

  it('si algo falla al aplicar no cambia nada, y se recupera después', async () => {
    const { orderId, creditId } = await t.requestCredit();
    vi.spyOn(t.app.get(AccountingService), 'record').mockRejectedValueOnce(
      new Error('fallo'),
    );
    await t.payInstallment(creditId, 1);
    expect((await t.creditOf(creditId)).status).toBe('pending');
    expect(await orderStatus(orderId)).toBe('pending');

    t.advanceMinutes(61);
    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('active');
    expect(await orderStatus(orderId)).toBe('approved');
    expect((await t.balances())['installments-receivable']).toBe(225_00);
  });

  it('cuando todo está aplicado, las tareas no cargan ningún crédito', async () => {
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    const load = vi.spyOn(
      t.app.get<CreditRepository>(CREDIT_REPOSITORY),
      'findById',
    );
    await t.runJobs();

    expect(load).not.toHaveBeenCalled();
  });

  it('un reembolso cuyo evento falló se registra después, una vez', async () => {
    const { orderId, creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    await t.app.get(RequestReturn).execute(STORE, orderId);
    vi.spyOn(t.app.get(AccountingService), 'record').mockRejectedValueOnce(
      new Error('fallo'),
    );
    await t.runPaymentJobs();
    expect((await t.balances())['refunds-payable']).toBe(-75_00);

    t.advanceDays(30);
    await t.runJobs();
    await t.runJobs();
    expect(await t.balances()).toEqual({});
  });

  it('anula la compra sin iniciar cuando vence el plazo', async () => {
    const { orderId, creditId } = await t.requestCredit();
    t.advanceMinutes(59);
    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('pending');

    t.advanceMinutes(1);
    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('cancelled');
    expect(await orderStatus(orderId)).toBe('cancelled');
    expect((await assess(300_00)).approved).toBe(true);
    await expect(t.openPayment(creditId, 1)).rejects.toThrow(
      InstallmentNotPayableError,
    );
  });

  it('no anula con un intento incierto hasta resolverlo', async () => {
    const { creditId } = await t.requestCredit();
    t.gateway.simulate({ losesResponses: true });
    await expect(t.openPayment(creditId, 1)).rejects.toThrow('uncertain');
    t.advanceMinutes(61);
    await t.runPaymentJobs();
    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('pending');

    t.gateway.simulate();
    await t.runPaymentJobs();
    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('cancelled');
  });

  it('un cobro de una compra anulada se reembolsa una vez y no paga a la tienda', async () => {
    const { orderId, creditId } = await t.requestCredit();
    t.advanceMinutes(60);
    await t.runJobs();
    const late = {
      reference: `installment:${creditId}:1`,
      amount: pen(75_00),
    };
    const outcome = await t.app.get(StartCharge).execute({
      ...late,
      customerId: 'ana',
      returnUrl: 'http://localhost:4200',
      method: 'simulated',
    });
    if (outcome.status !== 'ready') throw new Error(outcome.status);
    const code = outcome.paymentUrl.split('/').at(-1) ?? '';
    t.gateway.pay(code);
    await t.sendWebhook(code);
    await t.app.get(ApplyInstallmentPayment).execute(late);
    expect(await t.balances()).toEqual({
      cash: 75_00,
      'refunds-payable': -75_00,
    });

    await t.runPaymentJobs();
    await t.runPaymentJobs();
    await t.runJobs();
    expect(await t.balances()).toEqual({});
    expect((await t.creditOf(creditId)).status).toBe('cancelled');
    expect(await orderStatus(orderId)).toBe('cancelled');
    expect(await t.merchants.getSettlements(STORE)).toEqual([]);
  });

  it('atraso: mora, bloqueo y desbloqueo al ponerse al día', async () => {
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    t.advanceDays(16);
    await t.runJobs();
    await t.runJobs();

    expect(await t.creditOf(creditId)).toMatchObject({
      status: 'overdue',
      overdueBalance: pen(80_00),
    });
    expect(await t.app.get(GetPortfolio).execute()).toMatchObject({
      activeCredits: 1,
      overdueCredits: 1,
      outstanding: pen(230_00),
      overdue: pen(80_00),
    });
    expect(await assess()).toMatchObject({ reason: 'blocked' });

    await t.payInstallment(creditId, 2);
    expect((await t.creditOf(creditId)).status).toBe('active');
    expect(await assess()).toMatchObject({
      reason: 'too-many-active-purchases',
    });
    expect((await t.balances())['late-fee-income']).toBe(-5_00);
  });

  it('la mora no cambia con un pago abierto', async () => {
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    t.advanceDays(15);
    const code = await t.openPayment(creditId, 2);
    t.advanceDays(1);
    await t.runJobs();
    expect((await t.creditOf(creditId)).status).toBe('active');

    t.gateway.pay(code);
    await t.sendWebhook(code);
    expect((await t.creditOf(creditId)).outstandingBalance).toEqual(
      pen(150_00),
    );
  });

  it('a los 60 días registra la pérdida, y un pago posterior la reduce', async () => {
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    t.advanceDays(75);
    await t.runJobs();
    await t.runJobs();

    expect((await t.creditOf(creditId)).status).toBe('written-off');
    expect(await t.app.get(GetPortfolio).execute()).toMatchObject({
      activeCredits: 0,
      outstanding: pen(0),
      losses: pen(225_00),
      result: { type: 'loss', amount: pen(201_00) },
    });

    for (const number of [2, 3, 4]) await t.payInstallment(creditId, number);
    expect((await t.creditOf(creditId)).status).toBe('paid');
    expect(await t.app.get(GetPortfolio).execute()).toMatchObject({
      lateFees: pen(15_00),
      losses: pen(0),
      result: { type: 'profit', amount: pen(39_00) },
    });
    expect((await assess(300_00)).approved).toBe(true);
  });

  it('una devolución reembolsa cada cuota y deja todo en cero', async () => {
    const { orderId, creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    t.advanceDays(16);
    await t.runJobs();
    await t.payInstallment(creditId, 2);
    await requestReturn(orderId);
    await requestReturn(orderId);

    expect((await t.creditOf(creditId)).status).toBe('returned');
    expect(await t.balances()).toEqual({
      cash: 155_00,
      'refunds-payable': -155_00,
    });
    await t.runPaymentJobs();
    await t.runPaymentJobs();
    await t.runJobs();
    expect(await t.balances()).toEqual({});
    expect(await orderStatus(orderId)).toBe('returned');
    expect((await assess(300_00)).approved).toBe(true);
  });

  it('una compra ya pagada también se puede devolver', async () => {
    const { orderId, creditId } = await t.requestCredit();
    for (const number of [1, 2, 3, 4]) await t.payInstallment(creditId, number);
    await requestReturn(orderId);
    await t.runPaymentJobs();

    expect(await t.balances()).toEqual({});
  });

  it('registra un reembolso aunque se pierda su aviso interno', async () => {
    const { orderId, creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    await requestReturn(orderId);
    vi.spyOn(t.app.get(AccountingService), 'record').mockRejectedValueOnce(
      new Error('fallo'),
    );
    await t.runPaymentJobs();
    expect(await t.balances()).not.toEqual({});

    await t.runJobs();
    expect(await t.balances()).toEqual({});
  });

  it('solo devuelve la tienda dueña y sin pagos en curso', async () => {
    const { orderId, creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    await expect(requestReturn(orderId, 'otra')).rejects.toThrow(
      CreditNotFoundError,
    );
    await t.openPayment(creditId, 2);
    await expect(requestReturn(orderId)).rejects.toThrow(
      PaymentInProgressError,
    );
  });

  it('si la devolución falla a mitad no cambia nada', async () => {
    const { orderId, creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    const before = await t.balances();
    vi.spyOn(t.app.get(MerchantsService), 'returnOrder').mockRejectedValueOnce(
      new Error('fallo'),
    );

    await expect(requestReturn(orderId)).rejects.toThrow('fallo');
    expect((await t.creditOf(creditId)).status).toBe('active');
    expect(await t.balances()).toEqual(before);
    expect(await assess()).toMatchObject({ availableLimit: pen(75_00) });
  });

  it('recuerda cada cuota sin repetir avisos', async () => {
    const { creditId } = await t.requestCredit();
    await t.payInstallment(creditId, 1);
    for (const days of [12, 0, 3, 1, 0]) {
      t.advanceDays(days);
      await t.runJobs();
    }

    expect(t.notifications).toEqual([
      {
        recipientId: 'ana',
        subject: 'Tu cuota vence pronto',
        message: 'Cuota 2 de tu compra en Zapatería Andina: S/ 75.00.',
      },
      expect.objectContaining({ subject: 'Tu cuota vence hoy' }),
      expect.objectContaining({
        subject: 'Tu cuota está atrasada',
        message: 'Cuota 2 de tu compra en Zapatería Andina: S/ 80.00.',
      }),
    ]);
  });
});
