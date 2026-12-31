import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import {
  MerchantWebhookSender,
  SIGNATURE_HEADER,
} from './merchant-webhook.sender.js';
import type { MerchantData } from '../../domain/merchant/merchant.model.js';
import type { NoticeData } from '../../domain/notice/notice.model.js';

const now = new Date('2026-01-10T12:00:00Z');
const notice: NoticeData = {
  id: 'notice-1',
  merchantId: 'store-1',
  orderId: 'order-1',
  merchantOrderId: 'A-1',
  type: 'order.approved',
  createdAt: now,
  failures: 0,
  nextAttemptAt: now,
};

describe('MerchantWebhookSender', () => {
  let server: Server;
  let merchant: MerchantData;
  let status: number;
  let received: { body: string; signature: unknown }[];

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
    status = 200;
    received = [];
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        received.push({ body, signature: request.headers[SIGNATURE_HEADER] });
        response.writeHead(status, { location: '/other' }).end();
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const { port } = server.address() as AddressInfo;
    merchant = {
      id: 'store-1',
      name: 'Tienda',
      returnOrigins: [],
      webhookUrl: `http://127.0.0.1:${port}/webhook`,
      webhookSecret: 'secret',
      keyHash: 'hash',
      keyHint: 'abcd',
      status: 'active',
      createdAt: now,
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    server.close();
  });

  const send = (allowsLocal = true) =>
    new MerchantWebhookSender({ allowsLocal }).send(merchant, notice, now);

  it('fuera de desarrollo no llega a un servidor de la red interna', async () => {
    const { port } = new URL(merchant.webhookUrl);
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      const webhookUrl = `http://${host}:${port}/webhook`;
      merchant = { ...merchant, webhookUrl };
      expect(await send(false)).toBe(false);
    }
    expect(received).toEqual([]);
  });

  it('envía el aviso con una firma que la tienda puede comprobar', async () => {
    expect(await send()).toBe(true);

    const [{ body, signature } = { body: '', signature: '' }] = received;
    const timestamp = now.getTime() / 1_000;
    const expected = createHmac('sha256', 'secret')
      .update(`${timestamp}.${body}`)
      .digest('hex');
    expect(signature).toBe(`t=${timestamp},v1=${expected}`);
    expect(JSON.parse(body)).toEqual({
      id: 'notice-1',
      type: 'order.approved',
      orderId: 'order-1',
      merchantOrderId: 'A-1',
      createdAt: now.toISOString(),
    });
  });

  it('desde Docker busca en esta computadora a una tienda local', async () => {
    const sendFrom = (localHost: string, webhookUrl: string) =>
      new MerchantWebhookSender({ allowsLocal: true, localHost }).send(
        { ...merchant, webhookUrl },
        notice,
        now,
      );
    const { port } = new URL(merchant.webhookUrl);

    const local = `http://localhost:${port}/webhook`;
    expect(await sendFrom('127.0.0.1', local)).toBe(true);
    expect(await sendFrom('no-existe.invalid', local)).toBe(false);
    const other = `http://127.0.0.2:${port}/webhook`;
    expect(await sendFrom('127.0.0.1', other)).toBe(false);
    expect(received).toHaveLength(1);
  });

  it.each([500, 404, 302])('no da por entregado un %s', async (code) => {
    status = code;

    expect(await send()).toBe(false);
    expect(received).toHaveLength(1);
  });

  it('no falla si la tienda está caída', async () => {
    await new Promise((resolve) => server.close(resolve));

    expect(await send()).toBe(false);
  });
});
