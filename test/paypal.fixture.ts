import { PaypalGateway } from '../src/modules/payments/adapters/paypal/paypal.gateway.js';
import type { PaypalOrder } from '../src/modules/payments/adapters/paypal/paypal.model.js';
import type { WebhookRequest } from '../src/modules/payments/contracts/payment-gateway.interface.js';

interface Call {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers;
  readonly body: string;
}

type Unit = NonNullable<PaypalOrder['purchase_units']>[number] & {
  readonly custom_id: string;
  readonly amount: { readonly currency_code: string; readonly value: string };
};
type Order = PaypalOrder & { readonly purchase_units: readonly [Unit] };

/** PayPal simulado por HTTP, con las respuestas de su documentación. */
export function createPaypal(options: { webhookId?: string } = {}) {
  let now = new Date('2026-01-10T12:00:00Z');
  const orders = new Map<string, Order>();
  const requests = new Map<string, string>();
  const signed = new Set<string>();
  const calls: Call[] = [];
  /** Respuesta que reemplaza a la normal. */
  let override: ((call: Call) => Response | undefined) | undefined;

  const reply = (body: object, status = 200) => Response.json(body, { status });
  const find = (id: string) => {
    const order = orders.get(id);
    if (!order) throw new Error(`No existe la order ${id}.`);
    return order;
  };
  const update = (id: string, status: string, change: Partial<Unit> = {}) => {
    const order = find(id);
    const updated: Order = {
      ...order,
      status,
      purchase_units: [{ ...order.purchase_units[0], ...change }],
    };
    orders.set(id, updated);
    return updated;
  };
  /** Deja la captura de una order en el estado indicado. */
  const setCapture = (id: string, status = 'COMPLETED') =>
    update(id, 'COMPLETED', {
      payments: {
        captures: [
          {
            id: `CAPTURE-${id}`,
            status,
            amount: find(id).purchase_units[0].amount,
          },
        ],
      },
    });

  const answer = ({ method, path, headers, body }: Call): Response => {
    if (path === '/v1/oauth2/token') {
      return reply({ access_token: 'acceso', expires_in: 3600 });
    }
    if (path === '/v1/notifications/verify-webhook-signature') {
      const isValid = [...signed].some((raw) =>
        body.endsWith(`"webhook_event":${raw}}`),
      );
      return reply({ verification_status: isValid ? 'SUCCESS' : 'FAILURE' });
    }
    if (path === '/v2/checkout/orders') {
      const requestId = headers.get('PayPal-Request-Id') ?? '';
      const previous = requests.get(requestId);
      if (previous) return reply(find(previous));

      const id = `ORDER${orders.size + 1}`;
      const order: Order = {
        id,
        status: 'PAYER_ACTION_REQUIRED',
        purchase_units: JSON.parse(body).purchase_units,
        links: [
          {
            rel: 'payer-action',
            href: `https://www.sandbox.paypal.com/checkoutnow?token=${id}`,
          },
        ],
      };
      orders.set(id, order);
      requests.set(requestId, id);
      return reply(order, 201);
    }

    const [, , , , id = '', action] = path.split('/');
    if (path.startsWith('/v2/payments/captures/')) {
      const orderId = id.replace('CAPTURE-', '');
      const refund = { id: `REFUND-${orderId}`, status: 'COMPLETED' };
      const { payments } = setCapture(orderId, 'REFUNDED').purchase_units[0];
      update(orderId, 'COMPLETED', {
        payments: { ...payments, refunds: [refund] },
      });
      return reply(refund, 201);
    }
    const order = orders.get(id);
    if (!order) return reply({}, 404);
    if (method === 'GET') return reply(order);
    return action === 'capture' && order.status === 'APPROVED'
      ? reply(setCapture(id), 201)
      : reply({}, 422);
  };

  const gateway = new PaypalGateway({
    clientId: 'cliente',
    clientSecret: 'secreto',
    webhookId: 'aviso-1',
    now: () => new Date(now),
    ...options,
    fetch: async (input, init) => {
      const call: Call = {
        method: init?.method ?? 'GET',
        path: new URL(String(input)).pathname,
        headers: new Headers(init?.headers),
        body: String(init?.body ?? ''),
      };
      calls.push(call);
      return override?.(call) ?? answer(call);
    },
  });

  return {
    gateway,
    /** Llamadas que terminan en esa ruta. */
    callsTo: (end: string) => calls.filter(({ path }) => path.endsWith(end)),
    /** El cliente acepta pagar, pero aún no se captura. */
    approve: (id: string) => update(id, 'APPROVED'),
    setCapture,
    update,
    advanceMinutes: (minutes: number) => {
      now = new Date(now.getTime() + minutes * 60_000);
    },
    respondWith: (next?: typeof override) => {
      override = next;
    },
    disconnect: () => {
      override = () => {
        throw new TypeError('fetch failed');
      };
    },
    webhook: (id: string, change: object = {}): WebhookRequest => {
      const raw = JSON.stringify({
        id: `WH-${id}`,
        event_type: 'CHECKOUT.ORDER.APPROVED',
        resource: orders.get(id),
        ...change,
      });
      signed.add(raw);
      return {
        headers: {
          'paypal-auth-algo': 'SHA256withRSA',
          'paypal-cert-url': 'https://api.sandbox.paypal.com/cert',
          'paypal-transmission-id': 'envio-1',
          'paypal-transmission-sig': 'firma',
          'paypal-transmission-time': '2026-01-10T12:00:00Z',
        },
        rawBody: Buffer.from(raw),
      };
    },
  };
}
