import type { Money } from '../../../../kernel/money/money.js';
import type {
  CreditData,
  InstallmentData,
} from '../../domain/credit/credit.model.js';

export interface CreditSummary extends Pick<
  CreditData,
  | 'id'
  | 'orderId'
  | 'merchantName'
  | 'description'
  | 'status'
  | 'total'
  | 'createdAt'
> {
  readonly outstandingBalance: Money;
  readonly overdueBalance: Money;
  readonly installments: readonly Omit<InstallmentData, 'reminders'>[];
}
