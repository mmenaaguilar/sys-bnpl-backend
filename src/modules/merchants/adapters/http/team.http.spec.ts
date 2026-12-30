import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  addAccounts,
  company,
  roleOf,
} from '../../../../../test/accounts.fixture.js';
import { allowUserHeaders } from '../../../../../test/header.authenticator.js';
import { AppModule } from '../../../../app.module.js';
import { CLOCK } from '../../../../infrastructure/contracts/clock.interface.js';
import { SalesService } from '../../services/sales/sales.service.js';

const own = '/business/merchants';
const settings = {
  name: 'Café Rosa',
  returnOrigins: ['https://cafe.pe'],
  webhookUrl: 'https://cafe.pe/avisos',
};

describe('Rutas de colaboradores', () => {
  let app: INestApplication<App>;
  let now: Date;
  let path: string;
  let key: string;

  type User = readonly [id: string, role: string];
  const rosa: User = ['rosa', 'owner'];
  const luis: User = ['luis', 'collaborator'];
  const call = (
    method: 'get' | 'post' | 'put' | 'delete',
    url: string,
    [id, role]: User,
    body: object = {},
  ) =>
    request(app.getHttpServer())
      [method](url)
      .set('x-user-id', id)
      .set('x-user-role', role)
      .send(body);
  const invite = async (email = 'Luis@example.com') =>
    (await call('post', `${path}/invitations`, rosa, { email }).expect(201))
      .body.id as string;
  const accept = (id: string, user: User) =>
    call('post', `/business/invitations/${id}/accept`, user);
  const join = async () => {
    await accept(await invite(), ['luis', 'customer']).expect(200);
  };

  beforeEach(async () => {
    now = new Date('2026-01-10T15:00:00Z');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue({ now: () => new Date(now) })
      .compile();
    app = module.createNestApplication();
    allowUserHeaders(app);
    await app.init();
    await addAccounts(app, {
      rosa: '40000003',
      luis: '40000002',
      ana: '40000001',
    });
    const { body } = await call('post', own, ['rosa', 'customer'], {
      ...settings,
      company,
    }).expect(201);
    path = `${own}/${body.merchant.id}`;
    key = body.key;
  });

  afterEach(() => app.close());

  it('el invitado acepta y pasa a ser colaborador', async () => {
    const id = await invite();
    const { body } = await call('get', `/business/invitations/${id}`, [
      'luis',
      'customer',
    ]).expect(200);
    expect(body.merchantName).toBe('Café Rosa');

    await accept(id, ['luis', 'customer']).expect(200);
    await accept(id, luis).expect(422);
    expect(await roleOf(app, 'luis')).toBe('collaborator');
    const team = await call('get', `${path}/team`, rosa).expect(200);
    expect(team.body).toMatchObject({
      collaborators: [{ accountId: 'luis', email: 'luis@example.com' }],
      invitations: [],
    });
  });

  it('la invitación no sirve a otra persona, vencida ni cancelada', async () => {
    const id = await invite();
    await accept(id, ['ana', 'customer']).expect(422);
    await call('delete', `${path}/invitations/${id}`, rosa).expect(204);
    await accept(id, ['luis', 'customer']).expect(422);

    const late = await invite();
    now = new Date(now.getTime() + 7 * 86_400_000);
    await accept(late, ['luis', 'customer']).expect(422);
    expect(await roleOf(app, 'luis')).toBe('customer');
  });

  it('invitar otra vez el mismo correo reemplaza la invitación', async () => {
    const first = await invite();
    const second = await invite();

    await accept(first, ['luis', 'customer']).expect(422);
    await accept(second, ['luis', 'customer']).expect(200);
    await call('post', `${path}/invitations`, rosa, {
      email: 'luis@example.com',
    }).expect(422);
    await call('post', `${path}/invitations`, rosa, {
      email: 'rosa@example.com',
    }).expect(422);
  });

  it('limita los colaboradores, contando las invitaciones', async () => {
    for (let i = 0; i < 10; i += 1) await invite(`p${i}@example.com`);
    await call('post', `${path}/invitations`, rosa, {
      email: 'p10@example.com',
    }).expect(422);
  });

  it('el colaborador opera la tienda, pero no la controla', async () => {
    await join();
    const { body } = await call('get', own, luis).expect(200);
    expect(body).toMatchObject([{ name: 'Café Rosa', access: 'collaborator' }]);
    await call('get', `${path}/activity`, luis).expect(200);
    await call('put', path, luis, { ...settings, name: 'Café R.' }).expect(200);

    const forbidden = [
      ['post', `${path}/key`],
      ['post', `${path}/webhook-secret`],
      ['post', `${path}/close`],
      ['put', `${path}/company`],
      ['get', `${path}/team`],
      ['post', `${path}/invitations`],
      ['delete', `${path}/collaborators/rosa`],
    ] as const;
    const body2 = { ...company, email: 'ana@example.com' };
    for (const [method, url] of forbidden) {
      const asCollaborator = await call(method, url, luis, body2);
      expect([403, 422]).toContain(asCollaborator.status);
      await call(method, url, ['luis', 'owner'], body2).expect(422);
      await call(method, url, ['luis', 'admin'], body2).expect(422);
    }
  });

  it('un dueño invitado conserva su rol y no ve otras tiendas', async () => {
    await call('post', own, ['luis', 'customer'], {
      ...settings,
      company: { ...company, ruc: '20131312955' },
    }).expect(201);
    await call('get', `${path}/activity`, ['luis', 'owner']).expect(422);
    await accept(await invite(), ['luis', 'owner']).expect(200);

    expect(await roleOf(app, 'luis')).toBe('owner');
    const { body } = await call('get', own, ['luis', 'owner']).expect(200);
    expect(body.map(({ access }: { access: string }) => access)).toEqual([
      'owner',
      'collaborator',
    ]);
  });

  it('al salir pierde el acceso y vuelve a ser cliente', async () => {
    await join();
    await call('delete', `${path}/collaborators/luis`, rosa).expect(204);
    expect(await roleOf(app, 'luis')).toBe('customer');
    await call('get', `${path}/activity`, luis).expect(422);

    await join();
    await call('delete', `${path}/collaborators/luis`, luis).expect(204);
    expect(await roleOf(app, 'luis')).toBe('customer');
  });

  it('quien maneja la tienda no compra en ella', async () => {
    await join();
    const merchants = app.get(SalesService);
    const { id } = (await merchants.authenticate(key))?.toData() ?? {};
    await call('post', `/admin/merchants/${id}/activate`, [
      'jefa',
      'admin',
    ]).expect(200);
    const { body } = await request(app.getHttpServer())
      .post('/orders')
      .set('x-merchant-key', key)
      .send({
        merchantOrderId: 'A-1',
        amountCents: 100_00,
        currency: 'PEN',
        description: 'Café',
        successUrl: 'https://cafe.pe/ok',
        cancelUrl: 'https://cafe.pe/no',
      })
      .expect(200);
    const orderId = body.orderId as string;

    await expect(merchants.assertCanBuy(orderId, 'luis')).rejects.toThrow();
    await expect(merchants.assertCanBuy(orderId, 'rosa')).rejects.toThrow();
    await expect(
      merchants.assertCanBuy(orderId, 'ana'),
    ).resolves.toBeUndefined();
  });
});
