export interface PaypalOptions {
  readonly clientId: string;
  readonly clientSecret: string;
  /** Identifica nuestra suscripción a los avisos. Sin él se rechazan. */
  readonly webhookId?: string;
  readonly now: () => Date;
  readonly fetch?: typeof fetch;
}

interface PaypalAmount {
  readonly currency_code: string;
  readonly value: string;
}

export interface PaypalCapture {
  readonly id: string;
  readonly status: string;
  readonly amount?: PaypalAmount;
}

export interface PaypalRefund {
  readonly id: string;
  readonly status: string;
}

/** Campos que usamos de una order. */
export interface PaypalOrder {
  readonly id: string;
  readonly status: string;
  readonly purchase_units?: readonly {
    /** Guarda cuándo vence el cobro, porque PayPal no permite fijarlo. */
    readonly reference_id?: string;
    readonly payments?: {
      readonly captures?: readonly PaypalCapture[];
      readonly refunds?: readonly PaypalRefund[];
    };
  }[];
  readonly links?: readonly { readonly rel: string; readonly href: string }[];
}

export type PaypalResponse<T> =
  | { readonly status: 'ok'; readonly data: T }
  /** Rechazó la petición: no hizo lo pedido. */
  | { readonly status: 'error'; readonly code: number }
  /** No se sabe si hizo lo pedido. */
  | { readonly status: 'unknown' };
