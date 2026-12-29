import { Inject, Injectable } from '@nestjs/common';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import type { Credit } from '../../domain/credit/credit.js';
import type { CreditSummary } from './get-my-credits.model.js';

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
  ) {}

  async execute(customerId: string): Promise<CreditSummary[]> {
    return (await this.credits.findByCustomer(customerId)).map(summarize);
  }

  /** Devuelve `undefined` si no existe o es de otro cliente. */
  async findOne(
    customerId: string,
    creditId: string,
  ): Promise<CreditSummary | undefined> {
    const credit = await this.credits.findById(creditId);
    return credit?.customerId === customerId ? summarize(credit) : undefined;
  }
}
