import type { Money } from '../../../../kernel/money/money.js';

export interface Portfolio {
  /** Créditos en curso, incluidos los atrasados. */
  readonly activeCredits: number;
  readonly overdueCredits: number;
  /** Lo que falta cobrar, con mora y sin los créditos perdidos. */
  readonly outstanding: Money;
  readonly overdue: Money;
  readonly commissions: Money;
  readonly lateFees: Money;
  readonly losses: Money;
  /** Comisiones y moras cobradas, menos las pérdidas. */
  readonly result: {
    readonly type: 'profit' | 'loss';
    readonly amount: Money;
  };
}
