import type { MerchantData } from '../domain/merchant/merchant.model.js';
import { describeKey } from '../services/stores/stores.service.js';

/** Tienda de prueba. Solo existe si sus dos claves están en el entorno. */
export function readDemoMerchant(): MerchantData[] {
  const key = process.env.DEMO_MERCHANT_KEY;
  const webhookSecret = process.env.DEMO_MERCHANT_WEBHOOK_SECRET;
  if (!key || !webhookSecret) return [];
  const { origin } = new URL(
    process.env.DEMO_MERCHANT_URL || 'http://localhost:4300',
  );
  return [
    {
      ...describeKey(key),
      id: 'demo-store',
      name: 'Tienda de prueba',
      returnOrigins: [origin],
      webhookUrl: `${origin}/webhooks/sys-bnpl`,
      webhookSecret,
      status: 'active',
      createdAt: new Date(0),
    },
  ];
}
