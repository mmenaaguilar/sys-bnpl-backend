import type { Money } from '../../../../kernel/money/money.js';
import type { RiskAssessment } from '../../../risk/index.js';
import type { InstallmentData } from '../../domain/credit/credit.model.js';

export interface RequestCreditInput {
  readonly customerId: string;
  readonly orderId: string;
  readonly acceptsTerms: boolean;
}

/** Lo que el cliente debe ver antes de aceptar. */
export interface CreditQuote {
  readonly orderId: string;
  readonly total: Money;
  readonly installments: readonly Pick<
    InstallmentData,
    'number' | 'amount' | 'dueAt'
  >[];
  readonly lateFeePerInstallment: Money;
  readonly maxLateFeePerCredit: Money;
  readonly assessment: RiskAssessment;
}
