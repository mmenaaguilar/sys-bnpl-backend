import type { Order } from '../domain/order/order.js';
import type {
  Settlement,
  SettlementTotals,
} from '../domain/order/order.model.js';

export const ORDER_REPOSITORY = Symbol('OrderRepository');

export interface OrderRepository {
  save(order: Order): Promise<void>;
  findById(id: string): Promise<Order | undefined>;
  findByMerchantOrder(
    merchantId: string,
    merchantOrderId: string,
  ): Promise<Order | undefined>;
  /** Los últimos pedidos de una tienda, primero el más reciente. */
  findRecent(merchantId: string, limit: number): Promise<Order[]>;
  sumSettlements(merchantId: string): Promise<SettlementTotals>;
  addSettlement(settlement: Settlement): Promise<void>;
  findSettlements(merchantId: string): Promise<Settlement[]>;
}
