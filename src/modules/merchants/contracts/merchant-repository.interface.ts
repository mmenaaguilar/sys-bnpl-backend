import type { Merchant } from '../domain/merchant/merchant.model.js';

export const MERCHANT_REPOSITORY = Symbol('MerchantRepository');

export interface MerchantRepository {
  findById(id: string): Promise<Merchant | undefined>;
  /** Busca por la clave secreta, que se guarda solo como hash. */
  findByKey(key: string): Promise<Merchant | undefined>;
}
