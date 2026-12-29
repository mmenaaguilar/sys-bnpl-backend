export interface MercadoPagoOptions {
  readonly accessToken: string;
  /** Clave con la que Mercado Pago firma los avisos. Sin ella se rechazan. */
  readonly webhookSecret?: string;
  /** Correo del comprador, obligatorio en cada cobro. */
  readonly payerEmail: string;
  readonly now: () => Date;
  readonly fetch?: typeof fetch;
}

/** Campos que usamos de una order. */
export interface MercadoPagoOrder {
  readonly id: string;
  readonly status: string;
  readonly status_detail?: string;
  readonly external_reference?: string;
  readonly currency?: string;
  readonly total_paid_amount?: string;
  readonly checkout_url?: string;
  readonly transactions?: {
    readonly refunds?: readonly {
      readonly id: string;
      readonly status: string;
    }[];
  };
}

export type MercadoPagoResponse<T> =
  | { readonly status: 'ok'; readonly data: T }
  /** Rechazó la petición: no hizo lo pedido. */
  | { readonly status: 'error'; readonly code: number }
  /** No se sabe si hizo lo pedido. */
  | { readonly status: 'unknown' };
