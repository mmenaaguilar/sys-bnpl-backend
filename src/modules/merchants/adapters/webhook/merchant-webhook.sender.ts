import { createHmac, randomUUID } from 'node:crypto';
import { request as requestHttp } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import { Logger } from '@nestjs/common';
import type {
  MerchantWebhook,
  TestDelivery,
} from '../../contracts/merchant-webhook.interface.js';
import type { MerchantData } from '../../domain/merchant/merchant.model.js';
import type { NoticeData } from '../../domain/notice/notice.model.js';
import { publicLookup } from './public-lookup.js';

export const SIGNATURE_HEADER = 'x-sys-bnpl-signature';

export interface WebhookSenderOptions {
  /** Permite enviar a esta computadora, para desarrollar. */
  readonly allowsLocal: boolean;
  /** Reemplaza a `localhost` al conectar: en Docker, es el propio contenedor. */
  readonly localHost?: string;
}

const TIMEOUT_MS = 5_000;
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const isSuccess = (status: number) => status >= 200 && status < 300;

/**
 * Envía el aviso con la firma `t=<segundos>,v1=<HMAC-SHA256 de "t.cuerpo">`.
 * La fecha firmada permite a la tienda rechazar avisos antiguos.
 */
export class MerchantWebhookSender implements MerchantWebhook {
  private readonly logger = new Logger(MerchantWebhookSender.name);

  constructor(private readonly options: WebhookSenderOptions) {}

  async send(
    merchant: MerchantData,
    notice: NoticeData,
    now: Date,
  ): Promise<boolean> {
    const { id, type, orderId, merchantOrderId, createdAt } = notice;
    try {
      const status = await this.deliver(
        merchant,
        { id, type, orderId, merchantOrderId, createdAt },
        now,
      );
      if (isSuccess(status)) return true;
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

  async sendTest(merchant: MerchantData, now: Date): Promise<TestDelivery> {
    const content = { id: randomUUID(), type: 'test', createdAt: now };
    try {
      const status = await this.deliver(merchant, content, now);
      return { delivered: isSuccess(status), status };
    } catch {
      return { delivered: false };
    }
  }

  private deliver(
    merchant: MerchantData,
    content: object,
    now: Date,
  ): Promise<number> {
    const body = JSON.stringify(content);
    const timestamp = Math.floor(now.getTime() / 1_000);
    const signature = createHmac('sha256', merchant.webhookSecret)
      .update(`${timestamp}.${body}`)
      .digest('hex');
    return this.post(new URL(merchant.webhookUrl), body, {
      [SIGNATURE_HEADER]: `t=${timestamp},v1=${signature}`,
    });
  }

  /** Devuelve el estado de la respuesta. No sigue redirecciones. */
  private post(
    url: URL,
    body: string,
    headers: Record<string, string>,
  ): Promise<number> {
    const { allowsLocal, localHost } = this.options;
    if (!allowsLocal && isIP(url.hostname.replace(/[[\]]/g, ''))) {
      return Promise.reject(new Error('Una IP no pasa por la búsqueda.'));
    }
    const isLocal = allowsLocal && LOCAL_HOSTS.includes(url.hostname);
    const send = url.protocol === 'https:' ? requestHttps : requestHttp;
    return new Promise((resolve, reject) => {
      const request = send(url, {
        method: 'POST',
        ...(isLocal && localHost && { hostname: localHost }),
        headers: {
          ...headers,
          host: url.host,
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
