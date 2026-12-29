import { Inject, Injectable } from '@nestjs/common';
import { Money } from '../../../../kernel/money/money.js';
import {
  type AccountBalance,
  AccountingService,
} from '../../../accounting/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import type { Credit } from '../../domain/credit/credit.js';
import type { Portfolio } from './get-portfolio.model.js';

const total = (credits: readonly Credit[], select: (credit: Credit) => Money) =>
  Money.sum(credits.map(select), 'PEN');

/** Saldo de una cuenta en soles, en el lado donde aumenta. */
function net(
  balances: readonly AccountBalance[],
  account: AccountBalance['account'],
  side: 'debit' | 'credit',
): Money {
  const balance = balances.find(
    (item) => item.account === account && item.debit.currency === 'PEN',
  );
  if (!balance) return Money.zero('PEN');
  return side === 'debit'
    ? balance.debit.subtract(balance.credit)
    : balance.credit.subtract(balance.debit);
}

/** Situación del negocio: deuda, mora, pérdidas y ganancia real. */
@Injectable()
export class GetPortfolio {
  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly accounting: AccountingService,
  ) {}

  async execute(): Promise<Portfolio> {
    const credits = (await this.credits.findOpen()).filter(
      ({ status }) => status === 'active' || status === 'overdue',
    );
    const balances = await this.accounting.getBalances();
    const commissions = net(balances, 'commission-income', 'credit');
    const lateFees = net(balances, 'late-fee-income', 'credit');
    const losses = net(balances, 'credit-losses', 'debit');
    const income = commissions.add(lateFees);
    const isLoss = losses.isGreaterThan(income);
    return {
      activeCredits: credits.length,
      overdueCredits: credits.filter(({ status }) => status === 'overdue')
        .length,
      outstanding: total(credits, (credit) => credit.outstandingBalance()),
      overdue: total(credits, (credit) => credit.overdueBalance()),
      commissions,
      lateFees,
      losses,
      result: isLoss
        ? { type: 'loss', amount: losses.subtract(income) }
        : { type: 'profit', amount: income.subtract(losses) },
    };
  }
}
