import { Inject, Injectable, Logger } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import type { Money } from '../../../../kernel/money/money.js';
import { AccountingService } from '../../../accounting/index.js';
import { GetPaymentHistory } from '../../../payments/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import {
  installmentReference,
  parseInstallmentReference,
} from '../../domain/credit/credit.js';

/** Registra que un cliente recuperó el dinero de una cuota. */
@Injectable()
export class RecordRefund {
  private readonly logger = new Logger(RecordRefund.name);

  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly accounting: AccountingService,
    private readonly history: GetPaymentHistory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Repetirlo no crea otro asiento. */
  async execute(reference: string, amount: Money): Promise<void> {
    if (!parseInstallmentReference(reference)) return;
    await this.accounting.record({
      concept: 'Reembolso al cliente',
      reference: `refund-paid:${reference}`,
      lines: [
        { account: 'refunds-payable', side: 'debit', amount },
        { account: 'cash', side: 'credit', amount },
      ],
    });
  }

  /** Registra los reembolsos completados cuyo evento no se procesó. */
  async recoverMissed(): Promise<void> {
    const since = new Date(
      this.clock.now().getTime() -
        businessRules.credit.latePaymentSearchDays * 86_400_000,
    );
    for (const credit of await this.credits.findClosedSince(since)) {
      for (const { number } of credit.installments) {
        const reference = installmentReference(credit.id, number);
        try {
          await this.recover(reference, credit.customerId);
        } catch (error) {
          this.logger.error(
            `No se pudo registrar el reembolso ${reference}`,
            error,
          );
        }
      }
    }
  }

  private async recover(reference: string, customerId: string): Promise<void> {
    const payment = await this.history.execute(reference, customerId);
    if (payment?.status !== 'paid') return;
    const refunds = payment.entries.filter((entry) => entry.type === 'refund');
    if (
      refunds.length > 0 &&
      refunds.every(({ status }) => status === 'completed')
    ) {
      await this.execute(reference, payment.amount);
    }
  }
}
