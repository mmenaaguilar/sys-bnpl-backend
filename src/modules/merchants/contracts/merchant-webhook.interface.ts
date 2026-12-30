import type { MerchantData } from '../domain/merchant/merchant.model.js';
import type { NoticeData } from '../domain/notice/notice.model.js';

export const MERCHANT_WEBHOOK = Symbol('MerchantWebhook');

export interface MerchantWebhook {
  /** Devuelve `false` si la tienda no confirmó que lo recibió. */
  send(merchant: MerchantData, notice: NoticeData, now: Date): Promise<boolean>;
}
