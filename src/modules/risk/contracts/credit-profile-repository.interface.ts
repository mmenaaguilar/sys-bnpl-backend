import type { CreditProfile } from '../domain/credit-profile/credit-profile.js';

export const CREDIT_PROFILE_REPOSITORY = Symbol('CreditProfileRepository');

export interface CreditProfileRepository {
  save(profile: CreditProfile): Promise<void>;
  findByCustomer(customerId: string): Promise<CreditProfile | undefined>;
}
