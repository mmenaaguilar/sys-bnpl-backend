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
import type { Money } from '../../../../kernel/money/money.js';
import {
  type JournalLine,
  AccountingService,
} from '../../../accounting/index.js';
import { MerchantsService } from '../../../merchants/index.js';
import {
  type PaymentConfirmed,
  GetPaymentHistory,
  RequestRefund,
} from '../../../payments/index.js';
import { RiskService } from '../../../risk/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import { CreditNotFoundError } from '../../domain/credit/credit.errors.js';
import {
  type Credit,
  installmentReference,
  parseInstallmentReference,
} from '../../domain/credit/credit.js';
import type { InstallmentPayment } from '../../domain/credit/credit.model.js';

/** Aplica a su crédito un cobro confirmado por `payments`. */
@Injectable()
export class ApplyInstallmentPayment {
  private readonly logger = new Logger(ApplyInstallmentPayment.name);

  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly merchants: MerchantsService,
    private readonly risk: RiskService,
    private readonly accounting: AccountingService,
    private readonly history: GetPaymentHistory,
    private readonly requestRefund: RequestRefund,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Todo o nada. Repetirlo no cambia nada. */
  async execute({
    reference,
    amount,
  }: Pick<PaymentConfirmed, 'reference' | 'amount'>): Promise<void> {
    const target = parseInstallmentReference(reference);
    if (!target) return;
    await this.unitOfWork.run(async () => {
      const credit = await this.credits.findById(target.creditId);
      if (!credit) throw new CreditNotFoundError();
      if (credit.isInstallmentPaid(target.number)) return;
      if (credit.isClosed()) return this.refundLatePayment(reference, amount);

      const payment = credit.payInstallment(
        target.number,
        amount,
        this.clock.now(),
      );
      await this.credits.save(credit);
      if (payment.activated)
        await this.merchants.settleMerchant(credit.orderId);
      await this.risk.releaseLimit(
        credit.customerId,
        credit.id,
        payment.principal,
      );
      if (credit.isPaidWithoutLateFees()) {
        await this.risk.completePurchase(
          credit.customerId,
          credit.id,
          credit.total,
        );
      }
      await this.recordPayment(reference, amount, payment);
      await this.unblockIfUpToDate(credit.customerId);
    });
  }

  /** Aplica los cobros confirmados cuyo evento no se procesó. */
  async recoverMissed(): Promise<void> {
    const since = new Date(
      this.clock.now().getTime() -
        businessRules.credit.latePaymentSearchDays * 86_400_000,
    );
    const credits = [
      ...(await this.credits.findOpen()),
      ...(await this.credits.findClosedSince(since)),
    ];
    for (const credit of credits) {
      try {
        await this.recoverCredit(credit);
      } catch (error) {
        this.logger.error(
          `No se pudieron revisar los cobros del crédito ${credit.id}`,
          error,
        );
      }
    }
  }

  private async recoverCredit(credit: Credit): Promise<void> {
    for (const number of credit.unpaidNumbers) {
      const reference = installmentReference(credit.id, number);
      const payment = await this.history.execute(reference, credit.customerId);
      if (payment?.status === 'paid') {
        await this.execute({ reference, amount: payment.amount });
      }
    }
  }

  private async refundLatePayment(
    reference: string,
    amount: Money,
  ): Promise<void> {
    await this.accounting.record({
      concept: 'Cobro de un crédito cerrado',
      reference: `late-payment:${reference}`,
      lines: [
        { account: 'cash', side: 'debit', amount },
        { account: 'refunds-payable', side: 'credit', amount },
      ],
    });
    await this.requestRefund.execute({
      reference,
      reason: 'El crédito ya estaba cerrado.',
    });
  }

  private async recordPayment(
    reference: string,
    amount: Money,
    { principal, lateFee, recovered }: InstallmentPayment,
  ): Promise<void> {
    const lateFeeLines: JournalLine[] = lateFee.isZero()
      ? []
      : [{ account: 'late-fee-income', side: 'credit', amount: lateFee }];
    await this.accounting.record({
      concept: recovered ? 'Pago de un crédito perdido' : 'Pago de cuota',
      reference: `installment-paid:${reference}`,
      lines: [
        { account: 'cash', side: 'debit', amount },
        {
          account: recovered ? 'credit-losses' : 'installments-receivable',
          side: 'credit',
          amount: principal,
        },
        ...lateFeeLines,
      ],
    });
  }

  private async unblockIfUpToDate(customerId: string): Promise<void> {
    const credits = await this.credits.findByCustomer(customerId);
    if (credits.every((credit) => credit.isUpToDate())) {
      await this.risk.unblock(customerId);
    }
  }
}
