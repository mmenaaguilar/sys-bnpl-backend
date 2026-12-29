import { createHash } from 'node:crypto';
import type { MerchantRepository } from '../../contracts/merchant-repository.interface.js';
import type { Merchant } from '../../domain/merchant/merchant.model.js';

export interface MerchantCredentials {
  readonly merchant: Merchant;
  readonly key: string;
}

export class MerchantMemoryRepository implements MerchantRepository {
  private readonly merchants: Map<string, Merchant>;

  constructor(credentials: readonly MerchantCredentials[]) {
    this.merchants = new Map(
      credentials.map(({ merchant, key }) => [this.hash(key), merchant]),
    );
  }

  async findById(id: string): Promise<Merchant | undefined> {
    return [...this.merchants.values()].find((merchant) => merchant.id === id);
  }

  async findByKey(key: string): Promise<Merchant | undefined> {
    return this.merchants.get(this.hash(key));
  }

  private hash(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }
}
