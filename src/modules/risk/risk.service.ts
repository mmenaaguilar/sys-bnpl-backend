import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import type { Money } from '../../kernel/money/money.js';
import {
  CREDIT_PROFILE_REPOSITORY,
  type CreditProfileRepository,
} from './contracts/credit-profile-repository.interface.js';
import { CreditProfile } from './domain/credit-profile/credit-profile.js';
import type {
  BlockReason,
  RiskAssessment,
} from './domain/credit-profile/credit-profile.model.js';

/**
 * Evaluación crediticia simulada. Un cliente sin perfil empieza con las
 * condiciones de cliente nuevo.
 * Sus cambios se unen a la unidad de trabajo de quien lo llama.
 */
@Injectable()
export class RiskService {
  constructor(
    @Inject(CREDIT_PROFILE_REPOSITORY)
    private readonly profiles: CreditProfileRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  /** Solo consulta. `reserveLimit` vuelve a evaluar al reservar. */
  async assess(customerId: string, amount: Money): Promise<RiskAssessment> {
    return (await this.findOrCreate(customerId)).assess(amount);
  }

  /** Falla si la compra no se aprueba o ya tiene cupo reservado. */
  async reserveLimit(
    customerId: string,
    purchaseId: string,
    amount: Money,
  ): Promise<void> {
    await this.change(customerId, (profile) =>
      profile.reserveLimit(purchaseId, amount),
    );
  }

  /**
   * `amount` no incluye mora, porque la mora no usa cupo. Repetirlo libera
   * otra vez: quien llama debe evitar los pagos repetidos.
   */
  async releaseLimit(
    customerId: string,
    purchaseId: string,
    amount: Money,
  ): Promise<void> {
    await this.change(customerId, (profile) =>
      profile.releaseLimit(purchaseId, amount),
    );
  }

  /** Cuenta una compra pagada sin mora, que puede subir el nivel del cliente. */
  async completePurchase(
    customerId: string,
    purchaseId: string,
    total: Money,
  ): Promise<void> {
    await this.change(customerId, (profile) =>
      profile.completePurchase(purchaseId, total, businessRules.customerLevels),
    );
  }

  /** Deja de contar una compra devuelta, lo que puede bajar el nivel. */
  async revokePurchase(customerId: string, purchaseId: string): Promise<void> {
    await this.change(customerId, (profile) =>
      profile.revokePurchase(purchaseId, businessRules.customerLevels),
    );
  }

  async block(customerId: string, reason: BlockReason): Promise<void> {
    await this.change(customerId, (profile) => profile.block(reason));
  }

  async unblock(customerId: string): Promise<void> {
    await this.change(customerId, (profile) => profile.unblock());
  }

  private async change(
    customerId: string,
    action: (profile: CreditProfile) => void,
  ): Promise<void> {
    await this.unitOfWork.run(async () => {
      const profile = await this.findOrCreate(customerId);
      action(profile);
      await this.profiles.save(profile);
    });
  }

  private async findOrCreate(customerId: string): Promise<CreditProfile> {
    return (
      (await this.profiles.findByCustomer(customerId)) ??
      CreditProfile.create(customerId, businessRules.customerLevels.levels[0])
    );
  }
}
