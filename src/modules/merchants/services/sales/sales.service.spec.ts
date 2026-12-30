import { MemoryEventBus } from '../../../../infrastructure/adapters/memory.event-bus.js';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import { Money } from '../../../../kernel/money/money.js';
import type { AccountingService } from '../../../accounting/index.js';
import { MerchantMemoryRepository } from '../../adapters/memory/merchant-memory.repository.js';
import { NoticeMemoryRepository } from '../../adapters/memory/notice-memory.repository.js';
import { OrderMemoryRepository } from '../../adapters/memory/order-memory.repository.js';
import type { MerchantWebhook } from '../../contracts/merchant-webhook.interface.js';
import {
  MerchantNotActiveError,
  OwnMerchantPurchaseError,
} from '../../domain/merchant/merchant.errors.js';
import { Merchant } from '../../domain/merchant/merchant.js';
import {
  InvalidOrderError,
  InvalidOrderStateError,
  OrderAlreadyRegisteredError,
  OrderNotFoundError,
} from '../../domain/order/order.errors.js';
import type { NewOrder } from '../../domain/order/order.model.js';
import { TeamMemoryRepository } from '../../adapters/memory/team-memory.repository.js';
import { describeKey } from '../stores/stores.service.js';
import { SalesService } from './sales.service.js';

const pen = (cents: number) => Money.of(cents, 'PEN');

const store = Merchant.restore({
  ...describeKey('key-1'),
  id: 'store-1',
  ownerId: 'rosa',
  name: 'Tienda',
  returnOrigins: ['https://tienda.pe'],
  webhookUrl: 'https://tienda.pe/webhook',
  webhookSecret: 'secret',
  status: 'active',
  createdAt: new Date(0),
});
const otherStore = Merchant.restore({
  ...store.toData(),
  ...describeKey('key-2'),
  id: 'store-2',
});
const input: NewOrder = {
  merchantOrderId: 'A-1',
  amount: pen(300_00),
  description: 'Zapatillas',
  successUrl: 'https://tienda.pe/ok',
  cancelUrl: 'https://tienda.pe/cancel',
};

describe('SalesService', () => {
  let now: Date;
  let unitOfWork: MemoryUnitOfWork;
  let merchantRepository: MerchantMemoryRepository;
  let merchants: SalesService;
  const record = vi.fn<AccountingService['record']>();
  const reverse = vi.fn<AccountingService['reverse']>();
  const send = vi.fn<MerchantWebhook['send']>();
  const notify = vi.fn<() => Promise<void>>();

  beforeEach(() => {
    for (const mock of [record, reverse, notify]) {
      mock.mockReset().mockResolvedValue();
    }
    send.mockReset().mockResolvedValue(true);
    now = new Date('2026-01-10T12:00:00Z');
    unitOfWork = new MemoryUnitOfWork();
    merchantRepository = new MerchantMemoryRepository(unitOfWork, [
      store.toData(),
      otherStore.toData(),
    ]);
    merchants = new SalesService(
      merchantRepository,
      new OrderMemoryRepository(unitOfWork),
      new NoticeMemoryRepository(unitOfWork),
      { send, sendTest: vi.fn<MerchantWebhook['sendTest']>() },
      { record, reverse } as unknown as AccountingService,
      unitOfWork,
      new MemoryEventBus(unitOfWork),
      { notify },
      { now: () => new Date(now) },
      new TeamMemoryRepository(unitOfWork),
    );
  });

  const register = async () =>
    (await merchants.registerOrder(store, input)).orderId;
  const statusOf = async (id: string) => (await merchants.getOrder(id))?.status;
  const advanceMinutes = (minutes: number) => {
    now = new Date(now.getTime() + minutes * 60_000);
  };

  it('identifica a la tienda solo por su clave', async () => {
    expect(await merchants.authenticate('key-1')).toEqual(store);
    expect(await merchants.authenticate('store-1')).toBeUndefined();
    expect(await merchants.authenticate('')).toBeUndefined();
  });

  it('suspendida no vende, pero conserva sus ventas y puede devolverlas', async () => {
    const [sold, pending] = [
      await register(),
      (
        await merchants.registerOrder(store, {
          ...input,
          merchantOrderId: 'A-2',
        })
      ).orderId,
    ];
    await merchants.settleMerchant(sold);
    const suspended = Merchant.restore(store.toData());
    suspended.suspend();
    await merchantRepository.save(suspended);

    await expect(
      merchants.registerOrder(suspended, { ...input, merchantOrderId: 'A-3' }),
    ).rejects.toThrow(MerchantNotActiveError);
    await expect(merchants.assertCanBuy(pending, 'ana')).rejects.toThrow(
      MerchantNotActiveError,
    );
    await merchants.returnOrder(sold);
    expect(await statusOf(sold)).toBe('returned');
  });

  it('el dueño no puede comprar en su tienda', async () => {
    const orderId = await register();

    await expect(merchants.assertCanBuy(orderId, 'rosa')).rejects.toThrow(
      OwnMerchantPurchaseError,
    );
    await expect(merchants.assertCanBuy(orderId, 'ana')).resolves.toBe(
      undefined,
    );
  });

  it('registra el pedido y repetirlo devuelve el mismo enlace', async () => {
    const [first, second] = await Promise.all([
      merchants.registerOrder(store, input),
      merchants.registerOrder(store, { ...input }),
    ]);

    expect(first.checkoutUrl).toBe(
      `http://localhost:4200/checkout/${first.orderId}`,
    );
    expect(second).toEqual(first);
  });

  it('el mismo número con otro monto se rechaza, salvo en otra tienda', async () => {
    const orderId = await register();
    const changed = { ...input, amount: pen(1_00) };

    await expect(merchants.registerOrder(store, changed)).rejects.toThrow(
      OrderAlreadyRegisteredError,
    );
    const other = await merchants.registerOrder(otherStore, changed);
    expect(other.orderId).not.toBe(orderId);
  });

  it('no guarda un pedido con un dominio no registrado', async () => {
    const successUrl = 'https://otra.pe/ok';
    await expect(
      merchants.registerOrder(store, { ...input, successUrl }),
    ).rejects.toThrow(InvalidOrderError);

    await expect(merchants.registerOrder(store, input)).resolves.toBeDefined();
  });

  it('paga S/ 276 por una venta de S/ 300, una sola vez', async () => {
    const orderId = await register();
    await merchants.settleMerchant(orderId);
    await merchants.settleMerchant(orderId);

    expect(await merchants.getSettlements('store-1')).toMatchObject([
      {
        type: 'payment',
        amount: pen(300_00),
        commission: pen(24_00),
        net: pen(276_00),
      },
    ]);
    expect(await merchants.getSettlements('store-2')).toEqual([]);
    expect(record.mock.calls.map(([entry]) => entry)).toMatchObject([
      {
        reference: `sale:${orderId}`,
        lines: [
          { account: 'installments-receivable', amount: pen(300_00) },
          { account: 'merchants-payable', amount: pen(276_00) },
          { account: 'commission-income', amount: pen(24_00) },
        ],
      },
      {
        reference: `merchant-paid:${orderId}`,
        lines: [
          { account: 'merchants-payable', side: 'debit', amount: pen(276_00) },
          { account: 'cash', side: 'credit', amount: pen(276_00) },
        ],
      },
    ]);
  });

  it('devuelve al cliente a la página que corresponde', async () => {
    const orderId = await register();
    expect((await merchants.getOrder(orderId))?.returnUrl).toBe(
      input.cancelUrl,
    );

    await merchants.settleMerchant(orderId);
    expect((await merchants.getOrder(orderId))?.returnUrl).toBe(
      input.successUrl,
    );
  });

  it('una devolución revierte el pago y la comisión, una sola vez', async () => {
    const orderId = await register();
    await merchants.settleMerchant(orderId);
    await merchants.returnOrder(orderId);
    await merchants.returnOrder(orderId);

    expect(await statusOf(orderId)).toBe('returned');
    expect(await merchants.getSettlements('store-1')).toMatchObject([
      { type: 'payment' },
      { type: 'return', net: pen(276_00) },
    ]);
    expect(reverse.mock.calls).toEqual([
      [`sale:${orderId}`],
      [`merchant-paid:${orderId}`],
    ]);
  });

  it('un pedido anulado no se paga y uno sin aprobar no se devuelve', async () => {
    const orderId = await register();
    await expect(merchants.returnOrder(orderId)).rejects.toThrow(
      InvalidOrderStateError,
    );
    await merchants.cancelOrder(orderId);

    await expect(merchants.settleMerchant(orderId)).rejects.toThrow(
      InvalidOrderStateError,
    );
    await expect(merchants.settleMerchant('x')).rejects.toThrow(
      OrderNotFoundError,
    );
    expect(record).not.toHaveBeenCalled();
  });

  it('si falla la contabilidad no aprueba, no paga ni avisa', async () => {
    const orderId = await register();
    record.mockResolvedValueOnce().mockRejectedValueOnce(new Error('fallo'));

    await expect(merchants.settleMerchant(orderId)).rejects.toThrow('fallo');
    await merchants.sendPendingNotices();
    expect(await statusOf(orderId)).toBe('pending');
    expect(await merchants.getSettlements('store-1')).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('avisa una vez de cada pedido aprobado o anulado', async () => {
    await merchants.settleMerchant(await register());
    const second = await merchants.registerOrder(store, {
      ...input,
      merchantOrderId: 'A-2',
    });
    await merchants.cancelOrder(second.orderId);

    await merchants.sendPendingNotices();
    await merchants.sendPendingNotices();
    const sent = send.mock.calls.map(
      ([, { type, merchantOrderId }]) => `${merchantOrderId} ${type}`,
    );
    expect(sent.toSorted()).toEqual([
      'A-1 order.approved',
      'A-2 order.cancelled',
    ]);
  });

  it('si la tienda no responde reintenta, y la compra sigue aprobada', async () => {
    const orderId = await register();
    await merchants.settleMerchant(orderId);
    send.mockResolvedValueOnce(false);

    await merchants.sendPendingNotices();
    await merchants.sendPendingNotices();
    expect(send).toHaveBeenCalledTimes(1);
    expect(await statusOf(orderId)).toBe('approved');

    advanceMinutes(1);
    await merchants.sendPendingNotices();
    advanceMinutes(60);
    await merchants.sendPendingNotices();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('después de 10 fallos alerta una vez y deja de intentar', async () => {
    await merchants.settleMerchant(await register());
    send.mockResolvedValue(false);
    for (let attempt = 0; attempt < 12; attempt++) {
      await merchants.sendPendingNotices();
      advanceMinutes(60);
    }

    expect(send).toHaveBeenCalledTimes(10);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
