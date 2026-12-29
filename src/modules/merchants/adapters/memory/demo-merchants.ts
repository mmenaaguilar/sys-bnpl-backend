import type { MerchantCredentials } from './merchant-memory.repository.js';

interface DemoMerchant {
  readonly id: string;
  readonly name: string;
  /** Inicio del nombre de sus variables de entorno. */
  readonly prefix: string;
  readonly defaultUrl: string;
}

const DEMO_MERCHANTS: readonly DemoMerchant[] = [
  {
    id: 'demo-store',
    name: 'Zapatería Andina',
    prefix: 'DEMO_MERCHANT',
    defaultUrl: 'http://localhost:4300',
  },
  {
    id: 'demo-store-2',
    name: 'Tecno Sur',
    prefix: 'DEMO_MERCHANT_2',
    defaultUrl: 'http://localhost:4301',
  },
];

/** Tiendas de prueba. Cada una existe solo si sus dos claves están en el entorno. */
export function readDemoMerchants(): MerchantCredentials[] {
  return DEMO_MERCHANTS.flatMap(({ id, name, prefix, defaultUrl }) => {
    const key = process.env[`${prefix}_KEY`];
    const webhookSecret = process.env[`${prefix}_WEBHOOK_SECRET`];
    if (!key || !webhookSecret) return [];
    const { origin } = new URL(process.env[`${prefix}_URL`] || defaultUrl);
    return [
      {
        key,
        merchant: {
          id,
          name,
          returnOrigins: [origin],
          webhookUrl: `${origin}/webhooks/sys-bnpl`,
          webhookSecret,
        },
      },
    ];
  });
}
