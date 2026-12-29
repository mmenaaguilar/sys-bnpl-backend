import { Logger } from '@nestjs/common';
import type { StripeOptions, StripeResponse } from './stripe.model.js';

const API_URL = 'https://api.stripe.com';
const API_VERSION = '2026-12-16.endive';
const TIMEOUT_MS = 10_000;

/** Errores 4xx que no aseguran que la petición se haya descartado. */
const UNCERTAIN_CODES = [408, 409, 424, 429];

/** Peticiones a la API de Stripe, con tiempo máximo. */
export class StripeClient {
  private readonly logger = new Logger(StripeClient.name);

  constructor(
    private readonly options: Pick<StripeOptions, 'secretKey' | 'fetch'>,
  ) {}

  get<T>(path: string): Promise<StripeResponse<T>> {
    return this.send(path, { method: 'GET' });
  }

  /** Repetirlo con la misma clave no lo hace dos veces. */
  post<T>(
    path: string,
    fields: Readonly<Record<string, string>> = {},
    idempotencyKey?: string,
  ): Promise<StripeResponse<T>> {
    return this.send(path, {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: new URLSearchParams(fields),
    });
  }

  private async send<T>(
    path: string,
    init: RequestInit,
  ): Promise<StripeResponse<T>> {
    try {
      const response = await (this.options.fetch ?? fetch)(API_URL + path, {
        ...init,
        headers: {
          ...init.headers,
          Authorization: `Bearer ${this.options.secretKey}`,
          'Stripe-Version': API_VERSION,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        return { status: 'ok', data: (await response.json()) as T };
      }
      const { status } = response;
      if (status !== 404) {
        this.logger.warn(`Stripe respondió ${status} a ${init.method}`);
      }
      return status >= 500 || UNCERTAIN_CODES.includes(status)
        ? { status: 'unknown' }
        : { status: 'error', code: status };
    } catch {
      this.logger.warn(`Stripe no respondió a ${init.method}`);
      return { status: 'unknown' };
    }
  }
}
