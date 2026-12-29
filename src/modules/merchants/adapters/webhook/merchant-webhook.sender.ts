import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { MerchantWebhook } from '../../contracts/merchant-webhook.interface.js';
import type { Merchant } from '../../domain/merchant/merchant.model.js';
import type { NoticeData } from '../../domain/notice/notice.model.js';

export const SIGNATURE_HEADER = 'x-sys-bnpl-signature';

const TIMEOUT_MS = 5_000;

/**
 * Envía el aviso con la firma `t=<segundos>,v1=<HMAC-SHA256 de "t.cuerpo">`.
 * La fecha firmada permite a la tienda rechazar avisos antiguos.
 */
@Injectable()
export class MerchantWebhookSender implements MerchantWebhook {
  private readonly logger = new Logger(MerchantWebhookSender.name);

  async send(
    merchant: Merchant,
    notice: NoticeData,
    now: Date,
  ): Promise<boolean> {
    const body = JSON.stringify({
      id: notice.id,
      type: notice.type,
      orderId: notice.orderId,
      merchantOrderId: notice.merchantOrderId,
      createdAt: notice.createdAt,
    });
    const timestamp = Math.floor(now.getTime() / 1_000);
    const signature = createHmac('sha256', merchant.webhookSecret)
      .update(`${timestamp}.${body}`)
      .digest('hex');

    try {
      const response = await fetch(merchant.webhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [SIGNATURE_HEADER]: `t=${timestamp},v1=${signature}`,
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.ok) return true;
      this.logger.warn(
        `La tienda ${merchant.id} respondió ${response.status} al aviso ${notice.id}`,
      );
    } catch {
      this.logger.warn(
        `La tienda ${merchant.id} no respondió al aviso ${notice.id}`,
      );
    }
    return false;
  }
}
