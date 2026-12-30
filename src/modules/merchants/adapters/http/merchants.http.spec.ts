import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { allowUserHeaders } from '../../../../../test/header.authenticator.js';
import { AppModule } from '../../../../app.module.js';
import { SalesService } from '../../services/sales/sales.service.js';

const order = {
  merchantOrderId: 'A-1',
  amountCents: 300_00,
  description: 'Zapatillas',
  successUrl: 'http://localhost:4300/ok',
  cancelUrl: 'http://localhost:4300/cancel',
};

describe('Rutas de merchants', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    vi.stubEnv('DEMO_MERCHANT_KEY', 'test-key');
    vi.stubEnv('DEMO_MERCHANT_WEBHOOK_SECRET', 'test-secret');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    allowUserHeaders(app);
    await app.init();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  const register = (body: object, key = 'test-key') =>
    request(app.getHttpServer())
      .post('/orders')
      .set('x-merchant-key', key)
      .send(body);
  const get = (path: string, id: string, role: string) =>
    request(app.getHttpServer())
      .get(path)
      .set({ 'x-user-id': id, 'x-user-role': role });

  it('la tienda registra un pedido y el cliente lo ve sin datos internos', async () => {
    const { body } = await register(order).expect(200);
    const { body: seen } = await get(
      `/orders/${body.orderId}`,
      'ana',
      'customer',
    ).expect(200);

    expect(seen).toEqual({
      id: body.orderId,
      merchantId: 'demo-store',
      merchantName: 'Tienda de prueba',
      amount: { cents: 300_00, currency: 'PEN' },
      description: 'Zapatillas',
      status: 'pending',
      returnUrl: order.cancelUrl,
    });
    await get('/orders/x', 'ana', 'customer').expect(404);
  });

  it('la clave identifica a la tienda en todas sus rutas', async () => {
    const settlements = (key: string) =>
      request(app.getHttpServer())
        .get('/settlements')
        .set('x-merchant-key', key);

    await settlements('test-key').expect(200, []);
    await settlements('otra').expect(401);
    await request(app.getHttpServer())
      .get('/orders/x')
      .set('x-merchant-key', 'test-key')
      .expect(403);
  });

  it('exige la clave de la tienda', async () => {
    await register(order, 'otra').expect(401);
    await request(app.getHttpServer()).post('/orders').send(order).expect(401);
  });

  it('rechaza datos incompletos, montos con decimales y otros dominios', async () => {
    await register({}).expect(400);
    await register({ ...order, amountCents: '300' }).expect(400);
    await register({ ...order, amountCents: 10.5 }).expect(422);
    await register({ ...order, successUrl: 'https://otra.pe' }).expect(422);
  });

  it('cada tienda ve solo sus liquidaciones', async () => {
    const { body } = await register(order).expect(200);
    await app.get(SalesService).settleMerchant(body.orderId);

    const own = await get('/settlements', 'demo-store', 'merchant').expect(200);
    expect(own.body).toHaveLength(1);
    await get('/settlements', 'otra', 'merchant').expect(200, []);
    await get('/settlements', 'ana', 'customer').expect(403);
  });
});
