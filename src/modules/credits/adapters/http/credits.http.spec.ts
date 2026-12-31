import request from 'supertest';
import { createCredits, STORE } from '../../../../../test/credits.fixture.js';

describe('Rutas de credits', () => {
  let t: Awaited<ReturnType<typeof createCredits>>;

  beforeEach(async () => {
    t = await createCredits();
  });

  afterEach(() => t.close());

  const as = (id: string, role = 'customer') => {
    const headers = { 'x-user-id': id, 'x-user-role': role };
    const server = t.app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set(headers),
      post: (path: string, body: object = {}) =>
        request(server).post(path).set(headers).send(body),
    };
  };

  it('compra, paga, consulta y devuelve solo con peticiones HTTP', async () => {
    const orderId = await t.registerOrder();
    const ana = as('ana');
    const quote = await ana.get(`/orders/${orderId}/quote`).expect(200);
    expect(quote.body.installments).toHaveLength(4);

    const { body } = await ana
      .post('/credits', { orderId, acceptsTerms: true })
      .expect(200);
    const path = `/credits/${body.creditId}`;
    const charge = await ana
      .post(`${path}/installments/1/payment`, { method: 'simulated' })
      .expect(200);
    await request(t.app.getHttpServer())
      .post(new URL(charge.body.paymentUrl).pathname)
      .send({ result: 'approved', webhooks: 3 })
      .expect(200);

    const credit = await ana.get(path).expect(200);
    expect(credit.body).toMatchObject({
      status: 'active',
      outstandingBalance: { cents: 225_00, currency: 'PEN' },
    });
    const list = await ana.get('/credits').expect(200);
    expect(list.body).toEqual({ credits: [credit.body], total: 1 });
    const portfolio = await as('root', 'admin')
      .get('/credits/portfolio')
      .expect(200);
    expect(portfolio.body.activeCredits).toBe(1);

    await as(STORE, 'merchant').post(`/orders/${orderId}/return`).expect(204);
    const returned = await ana.get(path).expect(200);
    expect(returned.body.status).toBe('returned');
  });

  it('la compra incluye el pago en espera y se confirma al volver', async () => {
    const { creditId } = await t.requestCredit();
    const ana = as('ana');
    const detail = async () => (await ana.get(`/credits/${creditId}`)).body;
    expect(await detail()).not.toHaveProperty('nextPayment');

    t.gateway.pay(await t.openPayment(creditId, 1));
    const waiting = await detail();
    expect(waiting).toMatchObject({
      status: 'pending',
      nextPayment: { hasOpenAttempt: true },
    });
    await ana
      .post(`/payments/${waiting.nextPayment.reference}/verify`)
      .expect(204);

    const confirmed = await detail();
    expect(confirmed.status).toBe('active');
    expect(confirmed).not.toHaveProperty('nextPayment');
  });

  it('da las compras por página, primero la más reciente', async () => {
    const created: { orderId: string; creditId: string }[] = [];
    for (let count = 0; count < 3; count++) {
      const credit = await t.requestCredit();
      for (const number of [1, 2, 3, 4]) {
        await t.payInstallment(credit.creditId, number);
      }
      created.push(credit);
    }
    const [first, second, third] = created;
    const list = async (query: string) => {
      const { body } = await as('ana').get(`/credits?${query}`).expect(200);
      return [body.credits.map(({ id }: { id: string }) => id), body.total];
    };

    expect(await list('size=2')).toEqual([
      [third?.creditId, second?.creditId],
      3,
    ]);
    expect(await list('size=2&page=2')).toEqual([[first?.creditId], 3]);
    expect(await list('size=2&page=3')).toEqual([[], 3]);
    expect(await list(`orderId=${second?.orderId}`)).toEqual([
      [second?.creditId],
      1,
    ]);
    expect(await list(`ids=${first?.creditId},otra`)).toEqual([
      [first?.creditId],
      1,
    ]);
    await as('ana').get('/credits?page=0').expect(400);
  });

  it('separa a cada cliente y cada rol', async () => {
    const { orderId, creditId } = await t.requestCredit();
    const luis = as('luis');

    await luis.get(`/credits/${creditId}`).expect(404);
    await luis.get('/credits').expect(200, { credits: [], total: 0 });
    await luis
      .get(`/credits?orderId=${orderId}&ids=${creditId}`)
      .expect(200, { credits: [], total: 0 });
    await luis
      .post(`/credits/${creditId}/installments/1/payment`, {
        method: 'simulated',
      })
      .expect(422);
    await as('ana').post(`/orders/${orderId}/return`).expect(403);
    await as('ana').get('/credits/portfolio').expect(403);
    await as(STORE, 'merchant').get('/credits').expect(403);
    await request(t.app.getHttpServer()).get('/credits').expect(401);
  });

  it('explica los datos inválidos', async () => {
    const orderId = await t.registerOrder();
    const { creditId } = await t.requestCredit();
    const ana = as('ana');
    const pay = (number: string, body: object) =>
      ana.post(`/credits/${creditId}/installments/${number}/payment`, body);

    await ana.post('/credits', {}).expect(400);
    await ana.post('/credits', { orderId, acceptsTerms: 'sí' }).expect(422);
    await pay('1', {}).expect(400);
    await pay('uno', { method: 'simulated' }).expect(400);
    await pay('2', { method: 'simulated' }).expect(422);
    await pay('9', { method: 'simulated' }).expect(422);
  });
});
