import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { allowUserHeaders } from '../../../../../test/header.authenticator.js';
import { AppModule } from '../../../../app.module.js';

const settings = {
  name: 'Café Rosa',
  returnOrigins: ['https://cafe.pe'],
  webhookUrl: 'https://cafe.pe/avisos',
};
const order = {
  merchantOrderId: 'C-1',
  amountCents: 100_00,
  description: 'Cafetera',
  successUrl: 'https://cafe.pe/ok',
  cancelUrl: 'https://cafe.pe/cancel',
};

describe('Panel de tiendas', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    allowUserHeaders(app);
    await app.init();
  });

  afterEach(() => app.close());

  const call = (
    method: 'get' | 'post' | 'put',
    path: string,
    [id, role]: readonly [string, string],
    body?: object,
  ) =>
    request(app.getHttpServer())
      [method](path)
      .set({ 'x-user-id': id, 'x-user-role': role })
      .send(body);
  const rosa = ['rosa', 'customer'] as const;
  const luis = ['luis', 'customer'] as const;
  const admin = ['admin-1', 'admin'] as const;
  const own = '/business/merchants';
  const register = async () =>
    (await call('post', own, rosa, settings).expect(201)).body as {
      merchant: { id: string; status: string };
      key: string;
      webhookSecret: string;
    };
  const sell = (key: string) =>
    request(app.getHttpServer())
      .post('/orders')
      .set('x-merchant-key', key)
      .send(order);

  it('se registra, se aprueba y vende', async () => {
    const { merchant, key } = await register();
    expect(merchant.status).toBe('pending');
    await sell(key).expect(422);

    await call(
      'post',
      `/admin/merchants/${merchant.id}/activate`,
      admin,
    ).expect(200);
    const { body } = await sell(key).expect(200);
    const seen = await call('get', `/orders/${body.orderId}`, luis);
    expect(seen.body.merchantName).toBe('Café Rosa');

    await call('post', '/credits', rosa, {
      orderId: body.orderId,
      acceptsTerms: true,
    }).expect(422);

    await call('post', `/admin/merchants/${merchant.id}/suspend`, admin);
    await sell(key).expect(422);
  });

  it('las claves se ven una sola vez', async () => {
    const { key, webhookSecret } = await register();
    const seen = await call('get', own, rosa).expect(200);
    const all = await call('get', '/admin/merchants', admin).expect(200);

    for (const { text, body } of [seen, all]) {
      expect(body).toHaveLength(1);
      expect(body[0].keyHint).toBe(key.slice(-4));
      expect(text).not.toContain(key);
      expect(text).not.toContain(webhookSecret);
      expect(text).not.toMatch(/keyHash|webhookSecret/);
    }
  });

  it('una clave cambiada deja de servir', async () => {
    const { merchant, key } = await register();
    const { body } = await call('post', `${own}/${merchant.id}/key`, rosa);

    await sell(key).expect(401);
    await sell(body.key).expect(422);
  });

  it('nadie ve ni cambia la tienda de otro', async () => {
    const { merchant } = await register();
    const path = `${own}/${merchant.id}`;

    await call('get', own, luis).expect(200, []);
    await call('put', path, luis, settings).expect(422);
    await call('post', `${path}/key`, luis).expect(422);
    await call('post', `${path}/webhook-secret`, luis).expect(422);
    await call('get', '/admin/merchants', luis).expect(403);
    await call('post', `/admin/merchants/${merchant.id}/activate`, rosa).expect(
      403,
    );
    await call('get', own, ['nuevo', 'newcomer']).expect(403);
  });

  it('guarda los cambios y rechaza datos inválidos', async () => {
    const { merchant } = await register();
    const path = `${own}/${merchant.id}`;
    const { body } = await call('put', path, rosa, {
      ...settings,
      name: 'Café Nuevo',
    }).expect(200);
    expect(body.name).toBe('Café Nuevo');

    await call('put', path, rosa, {}).expect(400);
    await call('put', path, rosa, { ...settings, returnOrigins: 'x' }).expect(
      400,
    );
    await call('put', path, rosa, {
      ...settings,
      webhookUrl: 'http://10.0.0.1',
    }).expect(422);
  });

  it('una persona puede tener hasta 5 tiendas', async () => {
    for (let count = 0; count < 5; count++) await register();

    await call('post', own, rosa, settings).expect(422);
    await call('post', own, luis, settings).expect(201);
  });
});
