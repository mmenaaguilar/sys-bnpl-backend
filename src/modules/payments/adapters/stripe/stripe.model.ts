export interface StripeOptions {
  readonly secretKey: string;
  /** Firma de los avisos. Sin ella se rechazan. */
  readonly webhookSecret?: string;
  readonly now: () => Date;
  readonly fetch?: typeof fetch;
}

/** Campos que usamos de una sesión de Checkout. */
export interface StripeSession {
  readonly id: string;
  readonly status: string;
  readonly payment_status: string;
  readonly amount_total: number | null;
  readonly currency: string | null;
  readonly url: string | null;
  readonly payment_intent: string | null;
}

export interface StripeRefund {
  readonly id: string;
  readonly status: string;
}

export type StripeResponse<T> =
  | { readonly status: 'ok'; readonly data: T }
  /** Rechazó la petición: no hizo lo pedido. */
  | { readonly status: 'error'; readonly code: number }
  /** No se sabe si hizo lo pedido. */
  | { readonly status: 'unknown' };
