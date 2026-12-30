import { createHmac } from 'node:crypto';
import { request as requestHttp } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import { Logger } from '@nestjs/common';
import type { MerchantWebhook } from '../../contracts/merchant-webhook.interface.js';
import type { MerchantData } from '../../domain/merchant/merchant.model.js';
import type { NoticeData } from '../../domain/notice/notice.model.js';
import { publicLookup } from './public-lookup.js';

export const SIGNATURE_HEADER = 'x-sys-bnpl-signature';

const TIMEOUT_MS = 5_000;

/**
 * Envía el aviso con la firma `t=<segundos>,v1=<HMAC-SHA256 de "t.cuerpo">`.
 * La fecha firmada permite a la tienda rechazar avisos antiguos.
 */
export class MerchantWebhookSender implements MerchantWebhook {
  private readonly logger = new Logger(MerchantWebhookSender.name);

  /** Con `allowsLocal` puede enviar a esta computadora, para desarrollar. */
  constructor(private readonly options: { readonly allowsLocal: boolean }) {}

  async send(
    merchant: MerchantData,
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
      const status = await this.post(new URL(merchant.webhookUrl), body, {
        [SIGNATURE_HEADER]: `t=${timestamp},v1=${signature}`,
      });
      if (status >= 200 && status < 300) return true;
      this.logger.warn(
        `La tienda ${merchant.id} respondió ${status} al aviso ${notice.id}`,
      );
    } catch {
      this.logger.warn(
        `La tienda ${merchant.id} no respondió al aviso ${notice.id}`,
      );
    }
    return false;
  }

  /** Devuelve el estado de la respuesta. No sigue redirecciones. */
  private post(
    url: URL,
    body: string,
    headers: Record<string, string>,
  ): Promise<number> {
    const { allowsLocal } = this.options;
    if (!allowsLocal && isIP(url.hostname.replace(/[[\]]/g, ''))) {
      return Promise.reject(new Error('Una IP no pasa por la búsqueda.'));
    }
    const send = url.protocol === 'https:' ? requestHttps : requestHttp;
    return new Promise((resolve, reject) => {
      const request = send(url, {
        method: 'POST',
        headers: {
          ...headers,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
        },
        agent: false,
        lookup: allowsLocal ? undefined : publicLookup,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      request.on('error', reject);
      request.on('response', (response) => {
        response.destroy();
        resolve(response.statusCode ?? 0);
      });
      request.end(body);
    });
  }
}
