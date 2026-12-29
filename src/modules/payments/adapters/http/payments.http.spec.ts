import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { allowUserHeaders } from '../../../../../test/header.authenticator.js';
import { chargeInput } from '../../../../../test/payments.fixture.js';
import { AppModule } from '../../../../app.module.js';
import { StartCharge } from '../../use-cases/start-charge/start-charge.js';
import { SimulatedGateway } from '../simulated/simulated.gateway.js';

describe('Rutas de payments', () => {
  let app: INestApplication<App>;
  let server: App;
  let chargePath: string;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<INestApplication<App>>({
      rawBody: true,
    });
    allowUserHeaders(app);
    await app.init();
    server = app.getHttpServer();

    const outcome = await app.get(StartCharge).execute(chargeInput);
    if (outcome.status !== 'ready') throw new Error(outcome.status);
    chargePath = new URL(outcome.paymentUrl).pathname;
  });

  afterEach(() => app.close());

  const path = `/payments/${chargeInput.reference}`;
  const historyOf = (customerId: string) =>
    request(server).get(path).set('x-user-id', customerId);

  it('el cliente paga y ve su pago, aunque el aviso se repita', async () => {
    const { body } = await request(server)
      .post(chargePath)
      .send({ result: 'approved', webhooks: 3 })
      .expect(200);
    expect(body.webhooks).toEqual(['processed', 'repeated', 'repeated']);

    const history = await historyOf('customer-1').expect(200);
    expect(history.body.status).toBe('paid');
    await request(server).get(chargePath).expect(200);
  });

  it('el enlace de pago abre la página del front', async () => {
    const outcome = await app.get(StartCharge).execute(chargeInput);

    expect(outcome).toMatchObject({
      paymentUrl: `http://localhost:4200${chargePath}`,
    });
  });

  it('al volver confirma un pago cuyo aviso se perdió', async () => {
    await request(server)
      .post(chargePath)
      .send({ result: 'approved', webhooks: 0 })
      .expect(200);
    expect((await historyOf('customer-1')).body.status).toBe('pending');
    const verify = (customerId: string) =>
      request(server).post(`${path}/verify`).set('x-user-id', customerId);

    await verify('customer-2').expect(404);
    await request(server).post(`${path}/verify`).expect(401);
    expect((await historyOf('customer-1')).body.status).toBe('pending');
    await verify('customer-1').expect(204);
    expect((await historyOf('customer-1')).body.status).toBe('paid');
  });

  it('informa los medios de pago disponibles', async () => {
    const { body } = await request(server)
      .get('/payments/methods')
      .set('x-user-id', 'customer-1')
      .expect(200);

    expect(body).toContain('simulated');
    await request(server).get('/payments/methods').expect(401);
  });

  it('protege el pago de otros clientes y de quien no se identifica', async () => {
    await request(server).get(path).expect(401);
    await historyOf('customer-2').expect(404);
    await request(server)
      .post(`${path}/method`)
      .set('x-user-id', 'customer-2')
      .send({ method: 'simulated' })
      .expect(422);
    await historyOf('store-1').set('x-user-role', 'merchant').expect(403);
  });

  it('cambia el medio de pago y explica los errores', async () => {
    const change = (body?: object) =>
      request(server)
        .post(`${path}/method`)
        .set('x-user-id', 'customer-1')
        .send(body);

    const { body } = await change({ method: 'simulated' }).expect(200);
    expect(body.status).toBe('ready');
    await change({ method: 'cash' }).expect(422, {
      statusCode: 422,
      error: 'UnsupportedPaymentMethodError',
      message: 'El medio de pago no está disponible.',
    });
    await change().expect(400);
  });

  it('acepta un aviso firmado y rechaza uno sin firma', async () => {
    const gateway = app.get(SimulatedGateway);
    const code = chargePath.split('/').at(-1) ?? '';
    gateway.pay(code);
    const { headers, rawBody } = gateway.createWebhook(code);
    const send = () =>
      request(server)
        .post('/webhooks/simulated')
        .set('content-type', 'application/json');

    await send().send(rawBody.toString()).expect(401);
    await send()
      .set(headers as Record<string, string>)
      .send(rawBody.toString())
      .expect(200, { result: 'processed' });
  });

  it('pide otra vez el aviso si la pasarela no responde', async () => {
    const gateway = app.get(SimulatedGateway);
    const code = chargePath.split('/').at(-1) ?? '';
    const { headers, rawBody } = gateway.createWebhook(code);
    gateway.simulate({ offline: true });

    await request(server)
      .post('/webhooks/simulated')
      .set('content-type', 'application/json')
      .set(headers as Record<string, string>)
      .send(rawBody.toString())
      .expect(503);
  });

  it('valida lo que se pide a la pasarela simulada', async () => {
    const decide = (body: object) =>
      request(server).post(chargePath).send(body);

    await decide({ result: 'x' }).expect(400);
    await decide({ result: 'approved', webhooks: 6 }).expect(400);
    await decide({ result: 'rejected', webhooks: 0 }).expect(200);
    await decide({ result: 'approved' }).expect(400);
  });
});
