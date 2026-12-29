import { MemoryUnitOfWork } from '../../infrastructure/adapters/memory.unit-of-work.js';
import type {
  Merchant,
  MerchantNotice,
  Order,
  Settlement,
} from './merchants.model.js';

/** Guarda en memoria las tiendas, sus pedidos, liquidaciones y avisos. */
export class MerchantsRepository {
  private readonly orders = new Map<string, Order>();
  private readonly settlements = new Map<string, Settlement>();
  private readonly notices = new Map<string, MerchantNotice>();

  constructor(
    private readonly unitOfWork: MemoryUnitOfWork,
    private readonly merchants: readonly Merchant[],
  ) {}

  async findMerchant(id: string): Promise<Merchant | undefined> {
    return this.merchants.find((merchant) => merchant.id === id);
  }

  async findMerchantByKeyHash(keyHash: string): Promise<Merchant | undefined> {
    return this.merchants.find((merchant) => merchant.keyHash === keyHash);
  }

  async saveOrder(order: Order): Promise<void> {
    this.save(this.orders, order);
  }

  async findOrder(id: string): Promise<Order | undefined> {
    return this.orders.get(id);
  }

  async findMerchantOrder(
    merchantId: string,
    merchantOrderId: string,
  ): Promise<Order | undefined> {
    return [...this.orders.values()].find(
      (order) =>
        order.merchantId === merchantId &&
        order.merchantOrderId === merchantOrderId,
    );
  }

  async saveSettlement(settlement: Settlement): Promise<void> {
    this.save(this.settlements, settlement);
  }

  async findSettlements(merchantId: string): Promise<Settlement[]> {
    return [...this.settlements.values()].filter(
      (settlement) => settlement.merchantId === merchantId,
    );
  }

  async saveNotice(notice: MerchantNotice): Promise<void> {
    this.save(this.notices, notice);
  }

  async findPendingNotices(): Promise<MerchantNotice[]> {
    return [...this.notices.values()].filter(({ deliveredAt }) => !deliveredAt);
  }

  private save<T extends { readonly id: string }>(
    items: Map<string, T>,
    item: T,
  ): void {
    const previous = items.get(item.id);
    this.unitOfWork.onRollback(() => {
      if (previous) items.set(item.id, previous);
      else items.delete(item.id);
    });
    items.set(item.id, item);
  }
}
