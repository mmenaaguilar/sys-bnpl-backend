import type { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { MerchantRepository } from '../../contracts/merchant-repository.interface.js';
import type { MerchantData } from '../../domain/merchant/merchant.model.js';
import { Merchant } from '../../domain/merchant/merchant.js';

export class MerchantMemoryRepository implements MerchantRepository {
  private readonly merchants: Map<string, MerchantData>;

  constructor(
    private readonly unitOfWork: MemoryUnitOfWork,
    initial: readonly MerchantData[] = [],
  ) {
    this.merchants = new Map(initial.map((data) => [data.id, data]));
  }

  async save(merchant: Merchant): Promise<void> {
    const { id } = merchant;
    const previous = this.merchants.get(id);
    this.unitOfWork.onRollback(() => {
      if (previous) this.merchants.set(id, previous);
      else this.merchants.delete(id);
    });
    this.merchants.set(id, merchant.toData());
  }

  async findById(id: string): Promise<Merchant | undefined> {
    return this.filter((merchant) => merchant.id === id)[0];
  }

  async findByKeyHash(keyHash: string): Promise<Merchant | undefined> {
    return this.filter((merchant) => merchant.keyHash === keyHash)[0];
  }

  async findByOwner(ownerId: string): Promise<Merchant[]> {
    return this.filter((merchant) => merchant.ownerId === ownerId);
  }

  async findByRuc(ruc: string): Promise<Merchant[]> {
    return this.filter(({ company }) => company?.ruc === ruc);
  }

  async findAll(): Promise<Merchant[]> {
    return this.filter(() => true);
  }

  private filter(matches: (merchant: MerchantData) => boolean): Merchant[] {
    return [...this.merchants.values()]
      .filter(matches)
      .map((data) => Merchant.restore(data));
  }
}
