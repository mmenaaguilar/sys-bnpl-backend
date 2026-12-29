import { Inject, Injectable, Logger } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import { MerchantsService } from '../../../merchants/index.js';
import { GetPaymentHistory } from '../../../payments/index.js';
import { RiskService } from '../../../risk/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import { installmentReference } from '../../domain/credit/credit.js';

/** Anula las compras cuya primera cuota no se pagó a tiempo. */
@Injectable()
export class CancelUnstartedCredits {
  private readonly logger = new Logger(CancelUnstartedCredits.name);

  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly merchants: MerchantsService,
    private readonly risk: RiskService,
    private readonly history: GetPaymentHistory,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<void> {
    for (const { id, status } of await this.credits.findOpen()) {
      if (status !== 'pending') continue;
      try {
        await this.cancel(id);
      } catch (error) {
        this.logger.error(`No se pudo anular el crédito ${id}`, error);
      }
    }
  }

  /** Lo omite si hay un pago abierto, incierto o por aplicar. */
  private async cancel(creditId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const now = this.clock.now();
      const credit = await this.credits.findById(creditId);
      const windowMs = businessRules.credit.firstPaymentWindowMinutes * 60_000;
      if (
        credit?.status !== 'pending' ||
        now.getTime() < credit.createdAt.getTime() + windowMs
      ) {
        return;
      }
      const payment = await this.history.execute(
        installmentReference(credit.id, 1),
        credit.customerId,
      );
      if (payment?.hasOpenAttempt || payment?.status === 'paid') return;

      credit.cancel(now);
      await this.credits.save(credit);
      await this.risk.releaseLimit(credit.customerId, credit.id, credit.total);
      await this.merchants.cancelOrder(credit.orderId);
    });
  }
}
