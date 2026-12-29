import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import { processInBatches } from '../../../../kernel/batches.js';
import { AccountingService } from '../../../accounting/index.js';
import { GetPaymentHistory } from '../../../payments/index.js';
import { RiskService } from '../../../risk/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import { installmentReference } from '../../domain/credit/credit.js';

/** Vence cuotas, aplica la mora, avisa a `risk` y registra pérdidas. */
@Injectable()
export class ProcessOverdueCredits {
  private readonly logger = new Logger(ProcessOverdueCredits.name);

  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly risk: RiskService,
    private readonly accounting: AccountingService,
    private readonly history: GetPaymentHistory,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<void> {
    await processInBatches(
      (page) => this.credits.findNewlyOverdue(this.clock.now(), page),
      async (id) => {
        try {
          await this.process(id);
        } catch (error) {
          this.logger.error(
            `No se pudo revisar el atraso del crédito ${id}`,
            error,
          );
        }
      },
    );
  }

  /** Lo omite si hay un pago abierto, incierto o por aplicar. */
  private async process(creditId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const now = this.clock.now();
      const credit = await this.credits.findById(creditId);
      if (!credit) return;
      const next = credit.nextUnpaidNumber;
      const payment =
        next &&
        (await this.history.execute(
          installmentReference(credit.id, next),
          credit.customerId,
        ));
      if (payment && (payment.hasOpenAttempt || payment.status === 'paid')) {
        return;
      }

      const isNewlyOverdue = credit.updateOverdue(now);
      const loss = credit.writeOff(now);
      if (!isNewlyOverdue && !loss) return;
      await this.credits.save(credit);
      await this.risk.block(
        credit.customerId,
        loss ? 'credit-loss' : 'overdue',
      );
      await this.risk.recordLatePayment(
        credit.customerId,
        credit.id,
        credit.overdueNumbers,
      );
      if (!loss) return;
      await this.risk.recordLoss(credit.customerId, credit.id);
      await this.accounting.record({
        concept: 'Crédito incobrable',
        reference: `credit-loss:${credit.id}`,
        lines: [
          { account: 'credit-losses', side: 'debit', amount: loss },
          { account: 'installments-receivable', side: 'credit', amount: loss },
        ],
      });
    });
  }
}
