import { Logger } from '@nestjs/common';
import type {
  MercadoPagoOptions,
  MercadoPagoResponse,
} from './mercado-pago.model.js';

const API_URL = 'https://api.mercadopago.com';
const TIMEOUT_MS = 10_000;

/** Errores 4xx que no aseguran que la petición se haya descartado. */
const UNCERTAIN_CODES = [408, 429];

/** Peticiones a la API de Mercado Pago, con tiempo máximo. */
export class MercadoPagoClient {
  private readonly logger = new Logger(MercadoPagoClient.name);

  constructor(
    private readonly options: Pick<MercadoPagoOptions, 'accessToken' | 'fetch'>,
  ) {}

  get<T>(path: string): Promise<MercadoPagoResponse<T>> {
    return this.send(path, { method: 'GET' });
  }

  /** Repetirlo con la misma clave no lo hace dos veces. */
  post<T>(
    path: string,
    idempotencyKey: string,
    body?: object,
  ): Promise<MercadoPagoResponse<T>> {
    return this.send(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: body && JSON.stringify(body),
    });
  }

  private async send<T>(
    path: string,
    init: RequestInit,
  ): Promise<MercadoPagoResponse<T>> {
    try {
      const response = await (this.options.fetch ?? fetch)(API_URL + path, {
        ...init,
        headers: {
          ...init.headers,
          Authorization: `Bearer ${this.options.accessToken}`,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        return { status: 'ok', data: (await response.json()) as T };
      }
      const { status } = response;
      if (status !== 404 && status !== 409) {
        this.logger.warn(`Mercado Pago respondió ${status} a ${init.method}`);
      }
      return status >= 500 || UNCERTAIN_CODES.includes(status)
        ? { status: 'unknown' }
        : { status: 'error', code: status };
    } catch {
      this.logger.warn(`Mercado Pago no respondió a ${init.method}`);
      return { status: 'unknown' };
    }
  }
}
