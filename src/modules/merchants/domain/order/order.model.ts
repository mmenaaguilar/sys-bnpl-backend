import type { Money } from '../../../../kernel/money/money.js';

export type OrderStatus = 'pending' | 'approved' | 'cancelled' | 'returned';

export interface NewOrder {
  /** Número de pedido en la tienda; no se repite dentro de ella. */
  readonly merchantOrderId: string;
  readonly amount: Money;
  readonly description: string;
  readonly successUrl: string;
  readonly cancelUrl: string;
}

export interface OrderData extends NewOrder {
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

/** Suma de las liquidaciones de una tienda. */
export interface SettlementTotals {
  readonly sales: Money;
  readonly returns: Money;
  /** Comisión cobrada, sin la de las ventas devueltas. */
  readonly commission: Money;
  /** Lo que la tienda recibió, menos lo que devolvió. */
  readonly net: Money;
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
