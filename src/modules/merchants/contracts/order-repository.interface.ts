import type { Order } from '../domain/order/order.js';
import type {
  Settlement,
  SettlementTotals,
} from '../domain/order/order.model.js';

export interface OrderFilter {
  /** Cuántos se saltan antes de los que se piden. */
  readonly offset: number;
  readonly limit: number;
  /** Solo los creados desde aquí, incluido este instante. */
  readonly from?: Date;
  /** Solo los creados antes de aquí. */
  readonly until?: Date;
}

export interface OrderPage {
  readonly orders: readonly Order[];
  /** Cuántos cumplen el filtro en todas las páginas. */
  readonly total: number;
}

export const ORDER_REPOSITORY = Symbol('OrderRepository');

export interface OrderRepository {
  save(order: Order): Promise<void>;
  findById(id: string): Promise<Order | undefined>;
  findByMerchantOrder(
    merchantId: string,
    merchantOrderId: string,
  ): Promise<Order | undefined>;
  /** Una parte de los pedidos de una tienda, primero el más reciente. */
  findPage(merchantId: string, filter: OrderFilter): Promise<OrderPage>;
  sumSettlements(merchantId: string): Promise<SettlementTotals>;
  addSettlement(settlement: Settlement): Promise<void>;
  findSettlements(merchantId: string): Promise<Settlement[]>;
}
