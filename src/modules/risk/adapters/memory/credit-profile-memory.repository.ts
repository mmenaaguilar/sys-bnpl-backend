import { Injectable } from '@nestjs/common';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import type { CreditProfileRepository } from '../../contracts/credit-profile-repository.interface.js';
import { CreditProfile } from '../../domain/credit-profile/credit-profile.js';
import type { CreditProfileData } from '../../domain/credit-profile/credit-profile.model.js';

/** Guarda datos, no entidades: cambiar un perfil sin guardarlo no tiene efecto. */
@Injectable()
export class CreditProfileMemoryRepository implements CreditProfileRepository {
  private readonly profiles = new Map<string, CreditProfileData>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  async save(profile: CreditProfile): Promise<void> {
    const { customerId } = profile;
    const previous = this.profiles.get(customerId);
    this.unitOfWork.onRollback(() => {
      if (previous) this.profiles.set(customerId, previous);
      else this.profiles.delete(customerId);
    });
    this.profiles.set(customerId, profile.toData());
  }

  async findByCustomer(customerId: string): Promise<CreditProfile | undefined> {
    const data = this.profiles.get(customerId);
    return data && CreditProfile.restore(data);
  }
}
