import type { MerchantData } from '../domain/merchant/merchant.model.js';
import type { NoticeData } from '../domain/notice/notice.model.js';

export const MERCHANT_WEBHOOK = Symbol('MerchantWebhook');

export interface TestDelivery {
  /** La tienda confirmó que lo recibió. */
  readonly delivered: boolean;
  /** Código HTTP con que respondió, o `undefined` si no hubo respuesta. */
  readonly status?: number;
}

export interface MerchantWebhook {
  /** Devuelve `false` si la tienda no confirmó que lo recibió. */
  send(merchant: MerchantData, notice: NoticeData, now: Date): Promise<boolean>;
  /** Envía un aviso de tipo `test`, que no corresponde a ningún pedido. */
  sendTest(merchant: MerchantData, now: Date): Promise<TestDelivery>;
}
