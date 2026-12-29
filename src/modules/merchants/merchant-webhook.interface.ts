import type { Merchant, MerchantNotice } from './merchants.model.js';

export const MERCHANT_WEBHOOK = Symbol('MerchantWebhook');

export interface MerchantWebhook {
  /** Devuelve `false` si la tienda no confirmó que lo recibió. */
  send(merchant: Merchant, notice: MerchantNotice, now: Date): Promise<boolean>;
}
