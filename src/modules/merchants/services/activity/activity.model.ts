import type { Money } from '../../../../kernel/money/money.js';
import type { NoticeType } from '../../domain/notice/notice.model.js';
import type {
  OrderStatus,
  SettlementTotals,
} from '../../domain/order/order.model.js';

export interface NoticeSummary {
  readonly id: string;
  readonly type: NoticeType;
  /** `failed`: agotó sus intentos y hay que reenviarlo a mano. */
  readonly status: 'delivered' | 'waiting' | 'failed';
  readonly failures: number;
  readonly deliveredAt?: Date;
}

export interface MerchantOrder {
  readonly id: string;
  readonly merchantOrderId: string;
  readonly description: string;
  readonly status: OrderStatus;
  readonly createdAt: Date;
  readonly amount: Money;
  readonly commission: Money;
  /** Lo que recibe la tienda si la venta se aprueba. */
  readonly net: Money;
  readonly notice?: NoticeSummary;
}

export interface MerchantActivity {
  /** Comisión de las ventas nuevas. */
  readonly commissionPercent: number;
  readonly totals: SettlementTotals;
}

export interface MerchantOrderPage {
  /** Los más recientes primero. */
  readonly orders: readonly MerchantOrder[];
  /** Cuántos hay en todas las páginas. */
  readonly total: number;
}
