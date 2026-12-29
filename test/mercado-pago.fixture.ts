import { createHmac } from 'node:crypto';
import type { WebhookRequest } from '../src/modules/payments/contracts/payment-gateway.interface.js';
import { MercadoPagoGateway } from '../src/modules/payments/adapters/mercado-pago/mercado-pago.gateway.js';
import type { MercadoPagoOrder } from '../src/modules/payments/adapters/mercado-pago/mercado-pago.model.js';

const SECRET = 'clave-de-prueba';

interface Call {
  readonly method: string;
  readonly url: URL;
  readonly headers: Headers;
  readonly body?: Record<string, unknown>;
}

/** Mercado Pago simulado por HTTP, con las respuestas de su documentación. */
export function createMercadoPago(options: { webhookSecret?: string } = {}) {
  const orders = new Map<string, MercadoPagoOrder & { total_amount: string }>();
  const replies = new Map<string, MercadoPagoOrder>();
  const calls: Call[] = [];
  /** Respuesta que reemplaza a la normal. */
  let override: ((call: Call) => Response | undefined) | undefined;

  const reply = (body: object, status = 200) => Response.json(body, { status });

  const update = (id: string, change: Partial<MercadoPagoOrder>) => {
    const order = orders.get(id);
    if (!order) throw new Error(`No existe la order ${id}.`);
    const updated = { ...order, ...change };
    orders.set(id, updated);
    return updated;
  };

  const answer = ({ method, url, headers, body }: Call): Response => {
    const key = headers.get('X-Idempotency-Key') ?? '';
    const previous = replies.get(key);
    if (previous) return reply(previous);

    if (url.pathname === '/v1/orders' && method === 'POST') {
      const id = `ORDTST${orders.size + 1}`;
      const order = {
        id,
        status: 'created',
        status_detail: 'created',
        currency: 'PEN',
        external_reference: String(body?.['external_reference']),
        total_amount: String(body?.['total_amount']),
        total_paid_amount: '0.00',
        checkout_url: `https://www.mercadopago.com.pe/checkout?order_id=${id}`,
      };
      orders.set(id, order);
      replies.set(key, order);
      return reply(order, 201);
    }
    if (url.pathname === '/v1/orders') {
      const reference = url.searchParams.get('external_reference');
      return reply({
        data: [...orders.values()].filter(
          (order) => order.external_reference === reference,
        ),
      });
    }

    const [, , , id = '', action] = url.pathname.split('/');
    const order = orders.get(id);
    if (!order) return reply({}, 404);
    if (!action) return reply(order);
    if (action === 'cancel') {
      return order.status === 'created'
        ? reply(update(id, { status: 'canceled' }))
        : reply({}, 409);
    }
    if (order.status !== 'processed') return reply({}, 409);
    const refunded = update(id, {
      status: 'refunded',
      transactions: { refunds: [{ id: `REF-${id}`, status: 'processed' }] },
    });
    replies.set(key, refunded);
    return reply(refunded, 201);
  };

  const gateway = new MercadoPagoGateway({
    accessToken: 'token-de-prueba',
    webhookSecret: SECRET,
    payerEmail: 'comprador@example.com',
    now: () => new Date('2026-01-10T12:00:00Z'),
    ...options,
    fetch: async (input, init) => {
      const call: Call = {
        method: init?.method ?? 'GET',
        url: new URL(String(input)),
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      return override?.(call) ?? answer(call);
    },
  });

  return {
    gateway,
    calls,
    update,
    pay: (id: string) =>
      update(id, {
        status: 'processed',
        status_detail: 'accredited',
        total_paid_amount: orders.get(id)?.total_amount,
      }),
    respondWith: (next?: typeof override) => {
      override = next;
    },
    disconnect: () => {
      override = () => {
        throw new TypeError('fetch failed');
      };
    },
    webhook: (id: string, change: object = {}): WebhookRequest => {
      const ts = '1742505638683';
      const v1 = createHmac('sha256', SECRET)
        .update(`id:${id.toLowerCase()};request-id:aviso-1;ts:${ts};`)
        .digest('hex');
      return {
        headers: {
          'x-request-id': 'aviso-1',
          'x-signature': `ts=${ts},v1=${v1}`,
        },
        rawBody: Buffer.from(
          JSON.stringify({
            type: 'order',
            action: 'order.processed',
            data: { id },
            ...change,
          }),
        ),
      };
    },
  };
}
