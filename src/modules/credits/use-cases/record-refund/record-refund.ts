import { Injectable } from '@nestjs/common';
import { AccountingService } from '../../../accounting/index.js';
import {
  type CompletedRefund,
  DeliverResults,
} from '../../../payments/index.js';
import { parseInstallmentReference } from '../../domain/credit/credit.js';

/** Registra que un cliente recuperó el dinero de una cuota. */
@Injectable()
export class RecordRefund {
  constructor(
    private readonly accounting: AccountingService,
    private readonly results: DeliverResults,
  ) {}

  /** Repetirlo no crea otro asiento. */
  async execute({
    refundId,
    reference,
    amount,
  }: CompletedRefund): Promise<void> {
    if (!parseInstallmentReference(reference)) return;
    await this.accounting.record({
      concept: 'Reembolso al cliente',
      reference: `refund-paid:${reference}`,
      lines: [
        { account: 'refunds-payable', side: 'debit', amount },
        { account: 'cash', side: 'credit', amount },
      ],
    });
    await this.results.markRefundApplied(refundId);
  }

  /** Registra los reembolsos completados cuyo evento no se procesó. */
  async recoverMissed(): Promise<void> {
    await this.results.eachRefund((refund) => this.execute(refund));
  }
}
