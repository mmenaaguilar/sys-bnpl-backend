import type { Money } from '../../kernel/money/money.js';

export interface Merchant {
  readonly id: string;
  readonly name: string;
  /** Hash de la clave secreta: la clave original no se guarda. */
  readonly keyHash: string;
  /** Orígenes a los que se puede devolver al cliente, como `https://tienda.pe`. */
  readonly returnOrigins: readonly string[];
  readonly webhookUrl: string;
  /** Firma los avisos que se envían a la tienda. */
  readonly webhookSecret: string;
}

export type OrderStatus = 'pending' | 'approved' | 'cancelled' | 'returned';

export interface NewOrder {
  /** Número de pedido en la tienda; no se repite dentro de ella. */
  readonly merchantOrderId: string;
  readonly amount: Money;
  readonly description: string;
  readonly successUrl: string;
  readonly cancelUrl: string;
}

export interface Order extends NewOrder {
  readonly id: string;
  readonly merchantId: string;
  readonly status: OrderStatus;
  /** Copia de la comisión al registrar el pedido. */
  readonly commissionPercent: number;
  readonly createdAt: Date;
}

/** Lo que ve el cliente de un pedido. */
export interface OrderSummary {
  readonly id: string;
  readonly merchantId: string;
  readonly merchantName: string;
  readonly amount: Money;
  readonly description: string;
  readonly status: OrderStatus;
  /** Página de la tienda a la que debe volver según el estado. */
  readonly returnUrl: string;
}

export interface Settlement {
  readonly id: string;
  readonly merchantId: string;
  readonly orderId: string;
  readonly merchantOrderId: string;
  /** `payment`: se pagó a la tienda. `return`: la tienda devolvió ese pago. */
  readonly type: 'payment' | 'return';
  readonly amount: Money;
  readonly commission: Money;
  readonly net: Money;
  readonly date: Date;
}

/** Aviso pendiente o entregado sobre un pedido. */
export interface MerchantNotice {
  readonly id: string;
  readonly merchantId: string;
  readonly orderId: string;
  readonly merchantOrderId: string;
  readonly type: 'order.approved' | 'order.cancelled';
  readonly createdAt: Date;
  readonly failures: number;
  readonly nextAttemptAt: Date;
  readonly deliveredAt?: Date;
}
