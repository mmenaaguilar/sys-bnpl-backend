import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import { Money } from '../../../../kernel/money/money.js';
import type {
  OrderFilter,
  OrderPage,
  OrderRepository,
} from '../../contracts/order-repository.interface.js';
import type {
  OrderData,
  Settlement,
  SettlementTotals,
} from '../../domain/order/order.model.js';
import { Order } from '../../domain/order/order.js';

@Injectable()
export class OrderMemoryRepository implements OrderRepository {
  private readonly orders = new Map<string, OrderData>();
  private readonly settlements = new Map<string, Settlement>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(order: Order): Promise<void> {
    const previous = this.orders.get(order.id);
    this.unitOfWork.onRollback(() => {
      if (previous) this.orders.set(order.id, previous);
      else this.orders.delete(order.id);
    });
    this.orders.set(order.id, order.toData());
  }

  async findById(id: string): Promise<Order | undefined> {
    const data = this.orders.get(id);
    return data && Order.restore(data);
  }

  async findByMerchantOrder(
    merchantId: string,
    merchantOrderId: string,
  ): Promise<Order | undefined> {
    const data = [...this.orders.values()].find(
      (order) =>
        order.merchantId === merchantId &&
        order.merchantOrderId === merchantOrderId,
    );
    return data && Order.restore(data);
  }

  async findPage(
    merchantId: string,
    { offset, limit, from, until }: OrderFilter,
  ): Promise<OrderPage> {
    const found = [...this.orders.values()]
      .filter(
        (order) =>
          order.merchantId === merchantId &&
          (!from || order.createdAt >= from) &&
          (!until || order.createdAt < until),
      )
      .toReversed();
    return {
      orders: found
        .slice(offset, offset + limit)
        .map((data) => Order.restore(data)),
      total: found.length,
    };
  }

  async sumSettlements(merchantId: string): Promise<SettlementTotals> {
    const settlements = await this.findSettlements(merchantId);
    const sum = (
      type: Settlement['type'],
      field: 'amount' | 'commission' | 'net',
    ) =>
      Money.sum(
        settlements.filter((item) => item.type === type).map((i) => i[field]),
        'PEN',
      );
    return {
      sales: sum('payment', 'amount'),
      returns: sum('return', 'amount'),
      commission: sum('payment', 'commission').subtract(
        sum('return', 'commission'),
      ),
      net: sum('payment', 'net').subtract(sum('return', 'net')),
    };
  }

  async addSettlement(settlement: Settlement): Promise<void> {
    this.unitOfWork.onRollback(() => this.settlements.delete(settlement.id));
    this.settlements.set(settlement.id, settlement);
  }

  async findSettlements(merchantId: string): Promise<Settlement[]> {
    return [...this.settlements.values()].filter(
      (settlement) => settlement.merchantId === merchantId,
    );
  }
}
