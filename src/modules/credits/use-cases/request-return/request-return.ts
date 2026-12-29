import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import {
  type JournalLine,
  AccountingService,
} from '../../../accounting/index.js';
import { MerchantsService } from '../../../merchants/index.js';
import { GetPaymentHistory, RequestRefund } from '../../../payments/index.js';
import { RiskService } from '../../../risk/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import {
  CreditNotFoundError,
  PaymentInProgressError,
} from '../../domain/credit/credit.errors.js';
import { installmentReference } from '../../domain/credit/credit.js';
import type { PurchaseReturn } from '../../domain/credit/credit.model.js';

/** La tienda acepta la devolución total de una compra. */
@Injectable()
export class RequestReturn {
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

  /** Pide el reembolso de cada cuota pagada. Repetirlo no cambia nada. */
  async execute(merchantId: string, orderId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const credit = await this.credits.findByOrder(orderId);
      if (credit?.merchantId !== merchantId) throw new CreditNotFoundError();
      if (credit.status === 'returned') return;
      const next = credit.nextUnpaidNumber;
      const payment =
        next &&
        (await this.history.execute(
          installmentReference(credit.id, next),
          credit.customerId,
        ));
      if (payment && (payment.hasOpenAttempt || payment.status === 'paid')) {
        throw new PaymentInProgressError();
      }

      const result = credit.returnPurchase(this.clock.now());
      await this.credits.save(credit);
      if (!result.unpaidPrincipal.isZero()) {
        await this.risk.releaseLimit(
          credit.customerId,
          credit.id,
          result.unpaidPrincipal,
        );
      }
      await this.risk.revokePurchase(credit.customerId, credit.id);
      await this.merchants.returnOrder(orderId);
      await this.recordRefundsDue(credit.id, result);
      for (const number of result.paidInstallments) {
        await this.requestRefund.execute({
          reference: installmentReference(credit.id, number),
          reason: 'Devolución de la compra.',
        });
      }
      const others = await this.credits.findByCustomer(credit.customerId);
      if (others.every((other) => other.isUpToDate())) {
        await this.risk.unblock(credit.customerId);
      }
    });
  }

  private async recordRefundsDue(
    creditId: string,
    { paidPrincipal, paidLateFees }: PurchaseReturn,
  ): Promise<void> {
    const lateFeeLines: JournalLine[] = paidLateFees.isZero()
      ? []
      : [{ account: 'late-fee-income', side: 'debit', amount: paidLateFees }];
    await this.accounting.record({
      concept: 'Cuotas por reembolsar',
      reference: `purchase-returned:${creditId}`,
      lines: [
        {
          account: 'installments-receivable',
          side: 'debit',
          amount: paidPrincipal,
        },
        ...lateFeeLines,
        {
          account: 'refunds-payable',
          side: 'credit',
          amount: paidPrincipal.add(paidLateFees),
        },
      ],
    });
  }
}
