import { Logger } from '@nestjs/common';
import type { PaypalOptions, PaypalResponse } from './paypal.model.js';

/** Entorno de prueba de PayPal: nunca mueve dinero real. */
const API_URL = 'https://api-m.sandbox.paypal.com';
const TIMEOUT_MS = 10_000;

/** Segundos antes de vencer en que se renueva el acceso. */
const RENEWAL_MARGIN = 60;

/** Errores 4xx que no aseguran que la petición se haya descartado. */
const UNCERTAIN_CODES = [408, 409, 429];

/** Peticiones a la API de PayPal, con acceso renovado y tiempo máximo. */
export class PaypalClient {
  private readonly logger = new Logger(PaypalClient.name);
  private access?: { readonly token: string; readonly expiresAt: number };

  constructor(private readonly options: PaypalOptions) {}

  get<T>(path: string): Promise<PaypalResponse<T>> {
    return this.authorized(path, { method: 'GET' });
  }

  /** `body` es texto JSON. Repetirlo con la misma clave no lo hace dos veces. */
  post<T>(
    path: string,
    body: string,
    requestId?: string,
  ): Promise<PaypalResponse<T>> {
    return this.authorized(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(requestId && { 'PayPal-Request-Id': requestId }),
      },
      body,
    });
  }

  private async authorized<T>(
    path: string,
    init: RequestInit,
  ): Promise<PaypalResponse<T>> {
    const access = await this.authenticate();
    if (access.status !== 'ok') return access;

    const response = await this.send<T>(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${access.data}` },
    });
    if (response.status === 'error' && response.code === 401) {
      this.access = undefined;
    }
    return response;
  }

  private async authenticate(): Promise<PaypalResponse<string>> {
    const now = this.options.now().getTime();
    if (this.access && now < this.access.expiresAt) {
      return { status: 'ok', data: this.access.token };
    }
    const { clientId, clientSecret } = this.options;
    const credentials = Buffer.from(`${clientId}:${clientSecret}`);
    const response = await this.send<{
      readonly access_token: string;
      readonly expires_in: number;
    }>('/v1/oauth2/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials.toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (response.status !== 'ok') return response;

    const { access_token: token, expires_in: seconds } = response.data;
    this.access = {
      token,
      expiresAt: now + (seconds - RENEWAL_MARGIN) * 1000,
    };
    return { status: 'ok', data: token };
  }

  private async send<T>(
    path: string,
    init: RequestInit,
  ): Promise<PaypalResponse<T>> {
    try {
      const response = await (this.options.fetch ?? fetch)(API_URL + path, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        return { status: 'ok', data: (await response.json()) as T };
      }
      const { status } = response;
      if (status !== 404 && status !== 422) {
        this.logger.warn(`PayPal respondió ${status} a ${init.method}`);
      }
      return status >= 500 || UNCERTAIN_CODES.includes(status)
        ? { status: 'unknown' }
        : { status: 'error', code: status };
    } catch {
      this.logger.warn(`PayPal no respondió a ${init.method}`);
      return { status: 'unknown' };
    }
  }
}
