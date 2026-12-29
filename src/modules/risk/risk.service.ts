import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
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
  CreditProfileSummary,
  ReviewContext,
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
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Solo consulta. `reserveLimit` vuelve a evaluar al reservar. */
  async assess(customerId: string, amount: Money): Promise<RiskAssessment> {
    const profile = await this.findOrCreate(customerId);
    return profile.assess(amount, this.context());
  }

  /** Puntos, cupo e historial que ve el propio cliente. */
  async getProfile(customerId: string): Promise<CreditProfileSummary> {
    return (await this.findOrCreate(customerId)).summary(this.context());
  }

  /** Falla si la compra no se aprueba o ya tiene cupo reservado. */
  async reserveLimit(
    customerId: string,
    purchaseId: string,
    amount: Money,
  ): Promise<void> {
    await this.change(customerId, (profile, context) =>
      profile.reserveLimit(purchaseId, amount, context),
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
    await this.change(customerId, (profile, { now }) =>
      profile.releaseLimit(purchaseId, amount, now),
    );
  }

  /** Da puntos por una compra pagada sin mora. */
  async completePurchase(
    customerId: string,
    purchaseId: string,
    total: Money,
  ): Promise<void> {
    await this.change(customerId, (profile, context) =>
      profile.completePurchase(purchaseId, total, context),
    );
  }

  /** Quita los puntos que dio una compra devuelta. */
  async revokePurchase(customerId: string, purchaseId: string): Promise<void> {
    await this.change(customerId, (profile, context) =>
      profile.revokePurchase(purchaseId, context),
    );
  }

  /** Resta puntos por cada cuota atrasada que no se había avisado. */
  async recordLatePayment(
    customerId: string,
    purchaseId: string,
    installments: readonly number[],
  ): Promise<void> {
    await this.change(customerId, (profile, context) => {
      for (const installment of installments) {
        profile.recordLatePayment(purchaseId, installment, context);
      }
    });
  }

  /** Deja al cliente sin puntos por una compra que no pagó. */
  async recordLoss(customerId: string, purchaseId: string): Promise<void> {
    await this.change(customerId, (profile, context) =>
      profile.recordLoss(purchaseId, context),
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
    action: (profile: CreditProfile, context: ReviewContext) => void,
  ): Promise<void> {
    await this.unitOfWork.run(async () => {
      const profile = await this.findOrCreate(customerId);
      action(profile, this.context());
      await this.profiles.save(profile);
    });
  }

  private context(): ReviewContext {
    return { policy: businessRules.customer, now: this.clock.now() };
  }

  private async findOrCreate(customerId: string): Promise<CreditProfile> {
    return (
      (await this.profiles.findByCustomer(customerId)) ??
      CreditProfile.create(customerId, businessRules.customer)
    );
  }
}
