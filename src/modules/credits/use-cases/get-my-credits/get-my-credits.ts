import { Inject, Injectable } from '@nestjs/common';
import { GetPaymentHistory } from '../../../payments/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditFilter,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import {
  type Credit,
  installmentReference,
} from '../../domain/credit/credit.js';
import type {
  CreditDetail,
  CreditSummary,
  CreditSummaryPage,
} from './get-my-credits.model.js';

function summarize(credit: Credit): CreditSummary {
  const data = credit.toData();
  return {
    id: data.id,
    orderId: data.orderId,
    merchantName: data.merchantName,
    description: data.description,
    status: data.status,
    total: data.total,
    outstandingBalance: credit.outstandingBalance(),
    overdueBalance: credit.overdueBalance(),
    createdAt: data.createdAt,
    installments: data.installments.map(
      ({ number, amount, lateFee, dueAt, status, paidAt }) => ({
        number,
        amount,
        lateFee,
        dueAt,
        status,
        paidAt,
      }),
    ),
  };
}

/** Créditos de un cliente; nunca los de otro. */
@Injectable()
export class GetMyCredits {
  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly history: GetPaymentHistory,
  ) {}

  /** Una página, primero el más reciente. */
  async execute(
    customerId: string,
    filter: CreditFilter,
  ): Promise<CreditSummaryPage> {
    const { credits, total } = await this.credits.findPage(customerId, filter);
    return { credits: credits.map(summarize), total };
  }

  /** Devuelve `undefined` si no existe o es de otro cliente. */
  async findOne(
    customerId: string,
    creditId: string,
  ): Promise<CreditDetail | undefined> {
    const credit = await this.credits.findById(creditId);
    if (credit?.customerId !== customerId) return undefined;
    const next = credit.nextUnpaidNumber;
    const nextPayment =
      next &&
      (await this.history.execute(
        installmentReference(credit.id, next),
        customerId,
      ));
    return { ...summarize(credit), nextPayment: nextPayment || undefined };
  }
}
