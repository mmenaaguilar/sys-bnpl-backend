import { createHmac } from 'node:crypto';
import { StripeGateway } from '../src/modules/payments/adapters/stripe/stripe.gateway.js';
import type {
  StripeOptions,
  StripeRefund,
  StripeSession,
} from '../src/modules/payments/adapters/stripe/stripe.model.js';
import type { WebhookRequest } from '../src/modules/payments/contracts/payment-gateway.interface.js';

interface Call {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers;
  readonly fields: URLSearchParams;
}

const WEBHOOK_SECRET = 'secreto-de-avisos';

/** Stripe simulado por HTTP, con las respuestas de su documentación. */
export function createStripe(options: Partial<StripeOptions> = {}) {
  const now = new Date('2026-01-10T12:00:00Z');
  const sessions = new Map<string, StripeSession>();
  const requests = new Map<string, object>();
  const references = new Map<string, string>();
  const refunds: (StripeRefund & { readonly payment: string })[] = [];
  const calls: Call[] = [];
  /** Respuesta que reemplaza a la normal. */
  let override: ((call: Call) => Response | undefined) | undefined;

  const reply = (body: object, status = 200) => Response.json(body, { status });
  const update = (id: string, change: Partial<StripeSession>) => {
    const session = sessions.get(id);
    if (!session) throw new Error(`No existe la sesión ${id}.`);
    const updated = { ...session, ...change };
    sessions.set(id, updated);
    return updated;
  };

  const create = ({ path, fields }: Call): object => {
    if (path === '/v1/refunds') {
      const refund = {
        id: `re_${refunds.length + 1}`,
        status: 'succeeded',
        payment: fields.get('payment_intent') ?? '',
      };
      refunds.push(refund);
      return refund;
    }
    const id = `cs_test_${sessions.size + 1}`;
    const session: StripeSession = {
      id,
      status: 'open',
      payment_status: 'unpaid',
      amount_total: Number(
        fields.get('line_items[0][price_data][unit_amount]'),
      ),
      currency: fields.get('line_items[0][price_data][currency]'),
      url: `https://checkout.stripe.com/c/pay/${id}`,
      payment_intent: null,
    };
    sessions.set(id, session);
    references.set(id, fields.get('client_reference_id') ?? '');
    return session;
  };

  const answer = (call: Call): Response => {
    const { method, path, headers, fields } = call;
    const key = headers.get('Idempotency-Key');
    if (method === 'POST' && key) {
      const body = requests.get(key) ?? create(call);
      requests.set(key, body);
      return reply(body);
    }
    if (path === '/v1/refunds') {
      const payment = fields.get('payment_intent');
      return reply({
        data: refunds.filter((refund) => refund.payment === payment),
      });
    }
    const [, , , , id = '', action] = path.split('/');
    const session = sessions.get(id);
    if (!session) return reply({}, 404);
    if (action !== 'expire') return reply(session);
    return session.status === 'open'
      ? reply(update(id, { status: 'expired', url: null }))
      : reply({}, 400);
  };

  const gateway = new StripeGateway({
    secretKey: 'sk_test_clave',
    webhookSecret: WEBHOOK_SECRET,
    now: () => now,
    ...options,
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const call: Call = {
        method,
        path: url.pathname,
        headers: new Headers(init?.headers),
        fields:
          method === 'GET'
            ? url.searchParams
            : new URLSearchParams(String(init?.body ?? '')),
      };
      calls.push(call);
      return override?.(call) ?? answer(call);
    },
  });

  return {
    gateway,
    calls,
    refunds,
    update,
    pay: (id: string) =>
      update(id, {
        status: 'complete',
        payment_status: 'paid',
        payment_intent: `pi_${id}`,
      }),
    respondWith: (next?: typeof override) => {
      override = next;
    },
    disconnect: () => {
      override = () => {
        throw new TypeError('fetch failed');
      };
    },
    /** `ageSeconds` indica hace cuánto se firmó. */
    webhook: (id: string, change: object = {}, ageSeconds = 0) => {
      const rawBody = Buffer.from(
        JSON.stringify({
          id: `evt_${id}`,
          type: 'checkout.session.completed',
          data: { object: { id, client_reference_id: references.get(id) } },
          ...change,
        }),
      );
      const timestamp = now.getTime() / 1000 - ageSeconds;
      const signature = createHmac('sha256', WEBHOOK_SECRET)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex');
      return {
        headers: {
          'stripe-signature': `t=${timestamp},v1=${'0'.repeat(64)},v1=${signature},v0=otra`,
        },
        rawBody,
      } satisfies WebhookRequest;
    },
  };
}
