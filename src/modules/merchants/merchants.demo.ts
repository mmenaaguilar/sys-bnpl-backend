import type { Merchant } from './merchants.model.js';
import { hashKey } from './merchants.service.js';

/** Tienda de prueba. Solo existe si sus dos claves están en el entorno. */
export function readDemoMerchant(): Merchant[] {
  const key = process.env.DEMO_MERCHANT_KEY;
  const webhookSecret = process.env.DEMO_MERCHANT_WEBHOOK_SECRET;
  if (!key || !webhookSecret) return [];
  const origin = new URL(
    process.env.DEMO_MERCHANT_URL || 'http://localhost:4300',
  ).origin;
  return [
    {
      id: 'demo-store',
      name: 'Tienda de prueba',
      keyHash: hashKey(key),
      returnOrigins: [origin],
      webhookUrl: `${origin}/webhooks/sys-bnpl`,
      webhookSecret,
    },
  ];
}
