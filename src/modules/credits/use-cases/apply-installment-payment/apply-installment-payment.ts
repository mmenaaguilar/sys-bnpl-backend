import { Inject, Injectable } from '@nestjs/common';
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
  type ConfirmedPayment,
  DeliverResults,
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
  parseInstallmentReference,
} from '../../domain/credit/credit.js';
import type { InstallmentPayment } from '../../domain/credit/credit.model.js';

/** Aplica a su crédito un cobro confirmado por `payments`. */
@Injectable()
export class ApplyInstallmentPayment {
  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly merchants: MerchantsService,
    private readonly risk: RiskService,
    private readonly accounting: AccountingService,
    private readonly results: DeliverResults,
    private readonly requestRefund: RequestRefund,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Todo o nada. Repetirlo no cambia nada. */
  async execute({ reference, amount }: ConfirmedPayment): Promise<void> {
    const target = parseInstallmentReference(reference);
    if (!target) return;
    await this.unitOfWork.run(async () => {
      const credit = await this.credits.findById(target.creditId);
      if (!credit) throw new CreditNotFoundError();
      if (!credit.isInstallmentPaid(target.number)) {
        if (credit.isClosed()) await this.refundLatePayment(reference, amount);
        else await this.pay(credit, target.number, { reference, amount });
      }
      await this.results.markPaymentApplied(reference);
    });
  }

  /** Aplica los cobros confirmados cuyo evento no se procesó. */
  async recoverMissed(): Promise<void> {
    await this.results.eachPayment((payment) => this.execute(payment));
  }

  private async pay(
    credit: Credit,
    number: number,
    { reference, amount }: ConfirmedPayment,
  ): Promise<void> {
    const payment = credit.payInstallment(number, amount, this.clock.now());
    await this.credits.save(credit);
    if (payment.activated) await this.merchants.settleMerchant(credit.orderId);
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
