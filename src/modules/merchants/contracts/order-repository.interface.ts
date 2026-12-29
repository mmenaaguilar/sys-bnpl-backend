import type { Order } from '../domain/order/order.js';
import type { Settlement } from '../domain/order/order.model.js';

export const ORDER_REPOSITORY = Symbol('OrderRepository');

export interface OrderRepository {
  save(order: Order): Promise<void>;
  findById(id: string): Promise<Order | undefined>;
  findByMerchantOrder(
    merchantId: string,
    merchantOrderId: string,
  ): Promise<Order | undefined>;
  addSettlement(settlement: Settlement): Promise<void>;
  findSettlements(merchantId: string): Promise<Settlement[]>;
}
