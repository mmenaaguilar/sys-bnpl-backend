import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { addAccounts, company } from '../../../test/accounts.fixture.js';
import { createCredits, pen } from '../../../test/credits.fixture.js';
import { MerchantNotFoundError } from './domain/merchant/merchant.errors.js';
import { NoticeNotFoundError } from './domain/notice/notice.errors.js';
import { MerchantAccountsService } from './merchant-accounts.service.js';
import { MerchantActivityService } from './merchant-activity.service.js';
import { MerchantsService } from './merchants.service.js';

describe('Actividad de una tienda', () => {
  let t: Awaited<ReturnType<typeof createCredits>>;
  let activity: MerchantActivityService;
  let server: Server;
  let origin: string;
  let status: number;
  let received: { type: string }[];

  beforeEach(async () => {
    status = 204;
    received = [];
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        received.push(JSON.parse(body) as { type: string });
        response.writeHead(status).end();
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    t = await createCredits();
    activity = t.app.get(MerchantActivityService);
    await addAccounts(t.app, { rosa: '40000003', luis: '40000002' });
  });

  afterEach(async () => {
    await t.close();
    server.close();
  });

  const openStore = async (ownerId = 'rosa') => {
    const accounts = t.app.get(MerchantAccountsService);
    const { merchant, key } = await accounts.register(ownerId, {
      name: 'Café Rosa',
      returnOrigins: [origin],
      webhookUrl: `${origin}/avisos`,
      company:
        ownerId === 'rosa' ? company : { ...company, ruc: '20131312955' },
    });
    await accounts.activate(merchant.id);
    const service = t.app.get(MerchantsService);
    const store = await service.authenticate(key);
    if (!store) throw new Error('La tienda no existe.');
    const order = (merchantOrderId: string) =>
      service.registerOrder(store, {
        merchantOrderId,
        amount: pen(300_00),
        description: 'Cafetera',
        successUrl: `${origin}/ok`,
        cancelUrl: `${origin}/cancel`,
      });
    return { id: merchant.id, order, service };
  };
  const noticeOf = async (id: string) =>
    (await activity.get('rosa', id)).orders[0]?.notice;

  it('muestra ventas, devoluciones y lo recibido', async () => {
    const { id, order, service } = await openStore();
    const sold = await order('A-1');
    const returned = await order('A-2');
    await order('A-3');
    await service.settleMerchant(sold.orderId);
    await service.settleMerchant(returned.orderId);
    await service.returnOrder(returned.orderId);

    const { totals, orders } = await activity.get('rosa', id);
    expect(totals).toEqual({
      sales: pen(600_00),
      returns: pen(300_00),
      commission: pen(24_00),
      net: pen(276_00),
    });
    expect(orders).toMatchObject([
      { merchantOrderId: 'A-3', status: 'pending', notice: undefined },
      { merchantOrderId: 'A-2', status: 'returned' },
      { merchantOrderId: 'A-1', status: 'approved', net: pen(276_00) },
    ]);
  });

  it('una tienda sin ventas empieza en cero', async () => {
    const { id } = await openStore();

    expect(await activity.get('rosa', id)).toEqual({
      commissionPercent: 8,
      orders: [],
      totals: {
        sales: pen(0),
        returns: pen(0),
        commission: pen(0),
        net: pen(0),
      },
    });
  });

  it('un aviso agotado se reenvía al momento, y uno entregado no', async () => {
    const { id, order, service } = await openStore();
    status = 500;
    await service.settleMerchant((await order('A-1')).orderId);
    await vi.waitFor(async () =>
      expect(await noticeOf(id)).toMatchObject({ failures: 1 }),
    );
    expect(await noticeOf(id)).toMatchObject({ status: 'waiting' });
    for (let attempt = 0; attempt < 10; attempt++) {
      t.advanceMinutes(60);
      await service.sendPendingNotices();
    }
    const failed = await noticeOf(id);
    expect(failed).toMatchObject({ status: 'failed', failures: 10 });

    status = 204;
    await activity.resendNotice('rosa', id, failed?.id ?? '');
    await vi.waitFor(async () =>
      expect(await noticeOf(id)).toMatchObject({ status: 'delivered' }),
    );
    const sent = received.length;
    await activity.resendNotice('rosa', id, failed?.id ?? '');
    await service.sendPendingNotices();
    expect(received).toHaveLength(sent);
  });

  it('el aviso de prueba cuenta cómo respondió la tienda', async () => {
    const { id } = await openStore();
    expect(await activity.sendTest('rosa', id)).toEqual({
      delivered: true,
      status: 204,
    });
    expect(received).toMatchObject([{ type: 'test' }]);

    status = 401;
    expect(await activity.sendTest('rosa', id)).toEqual({
      delivered: false,
      status: 401,
    });
    server.close();
    server.closeAllConnections();
    expect(await activity.sendTest('rosa', id)).toEqual({ delivered: false });
  });

  it('nadie ve ni usa la tienda de otro', async () => {
    const own = await openStore();
    const other = await openStore('luis');
    status = 500;
    await other.service.settleMerchant((await other.order('A-1')).orderId);
    const [sold] = (await activity.get('luis', other.id)).orders;

    for (const attempt of [
      () => activity.get('luis', own.id),
      () => activity.sendTest('luis', own.id),
      () => activity.resendNotice('luis', own.id, 'x'),
    ]) {
      await expect(attempt()).rejects.toThrow(MerchantNotFoundError);
    }
    await expect(
      activity.resendNotice('rosa', own.id, sold?.notice?.id ?? ''),
    ).rejects.toThrow(NoticeNotFoundError);
  });
});
