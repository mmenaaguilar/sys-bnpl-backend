import type { Merchant } from '../domain/merchant/merchant.js';

export const MERCHANT_REPOSITORY = Symbol('MerchantRepository');

export interface MerchantRepository {
  save(merchant: Merchant): Promise<void>;
  findById(id: string): Promise<Merchant | undefined>;
  findByKeyHash(keyHash: string): Promise<Merchant | undefined>;
  findByOwner(ownerId: string): Promise<Merchant[]>;
  findByRuc(ruc: string): Promise<Merchant[]>;
  findAll(): Promise<Merchant[]>;
}
