import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { allowUserHeaders } from '../../../../../test/header.authenticator.js';
import {
  addAccounts,
  company,
  roleOf,
} from '../../../../../test/accounts.fixture.js';
import { AuthService } from '../../../auth/index.js';
import { AppModule } from '../../../../app.module.js';

const settings = {
  name: 'Café Rosa',
  returnOrigins: ['https://cafe.pe'],
  webhookUrl: 'https://cafe.pe/avisos',
  company,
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
    await addAccounts(app, {
      rosa: '40000003',
      luis: '40000002',
      'admin-1': '40000004',
    });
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
  const rosa = ['rosa', 'owner'] as const;
  const luis = ['luis', 'owner'] as const;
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

  it('registrada solo con su nombre, vende después de completar las direcciones', async () => {
    const { name } = settings;
    const { body } = await call('post', own, rosa, { name, company }).expect(
      201,
    );
    const path = `${own}/${body.merchant.id}`;
    expect(body.merchant).toMatchObject({ returnOrigins: [], webhookUrl: '' });
    const test = await call('post', `${path}/test-notice`, rosa);
    expect(test.body).toEqual({ delivered: false });

    await call('post', `/admin/merchants/${body.merchant.id}/activate`, admin);
    await sell(body.key).expect(422);
    await call('put', path, rosa, settings).expect(200);
    await sell(body.key).expect(200);
  });

  it('registrar la primera tienda convierte al cliente en dueño', async () => {
    const customer = ['rosa', 'customer'] as const;
    await call('get', own, customer).expect(403);
    await call('post', own, customer, settings).expect(201);

    expect(await roleOf(app, 'rosa')).toBe('owner');
    await call('post', own, admin, {
      ...settings,
      company: { ...company, ruc: '20131312955' },
    }).expect(201);
    expect((await call('get', own, admin)).body).toHaveLength(1);
  });

  it('quien deja de administrar vuelve a ser dueño si tiene tiendas', async () => {
    const auth = app.get(AuthService);
    await register();
    vi.stubEnv('ADMIN_EMAIL', 'rosa@example.com');
    await auth.syncAdmin();
    expect(await roleOf(app, 'rosa')).toBe('admin');

    vi.stubEnv('ADMIN_EMAIL', 'admin-1@example.com');
    await auth.syncAdmin();
    vi.unstubAllEnvs();
    expect(await roleOf(app, 'rosa')).toBe('owner');
    expect(await roleOf(app, 'admin-1')).toBe('admin');
  });

  it('el RUC de una persona debe contener su DNI', async () => {
    const withRuc = (ruc: string) => ({
      ...settings,
      company: { ...company, ruc },
    });
    await call('post', own, luis, withRuc('10400000030')).expect(422);
    await call('post', own, rosa, withRuc('10400000030')).expect(201);
    await call('post', own, rosa, withRuc('20100070971')).expect(422);
    await call('post', own, rosa, { ...settings, company: {} }).expect(400);
  });

  it('un RUC sin aprobar no se reserva; aprobado, es de una sola cuenta', async () => {
    const { merchant } = await register();
    const second = await call('post', own, luis, settings).expect(201);
    const activate = (id: string) =>
      call('post', `/admin/merchants/${id}/activate`, admin);

    await activate(merchant.id).expect(200);
    await activate(second.body.merchant.id).expect(422);
    await call('post', own, luis, settings).expect(422);
    await call('post', own, rosa, settings).expect(201);
  });

  it('el dueño desvincula su tienda y deja de vender', async () => {
    const { merchant, key } = await register();
    const path = `${own}/${merchant.id}`;
    await call('post', `/admin/merchants/${merchant.id}/activate`, admin);
    await sell(key).expect(200);

    await call('put', `${path}/company`, rosa, {
      ...company,
      phone: '052111222',
    }).expect(200);
    await call('post', `${path}/close`, luis).expect(422);
    const { body } = await call('post', `${path}/close`, rosa).expect(200);
    expect(body).toMatchObject({
      status: 'closed',
      company: { phone: '052111222' },
    });
    await sell(key).expect(422);
    await call(
      'post',
      `/admin/merchants/${merchant.id}/activate`,
      admin,
    ).expect(422);
    await call('get', `${path}/activity`, rosa).expect(200);
    const page = await call('get', `${path}/orders?page=1&size=5`, rosa);
    expect(page.body).toMatchObject({
      orders: [{ merchantOrderId: 'C-1' }],
      total: 1,
    });
    await call('get', `${path}/orders?page=0`, rosa).expect(400);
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
    const [first] = (await call('get', own, rosa)).body as { id: string }[];
    await call('post', `${own}/${first?.id}/close`, rosa).expect(200);
    await register();
  });
});
