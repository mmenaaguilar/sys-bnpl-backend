import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
import { AccountingModule } from '../accounting/index.js';
import { MerchantsModule } from '../merchants/index.js';
import { PaymentsModule } from '../payments/index.js';
import { RiskModule } from '../risk/index.js';
import { CreditsListener } from './adapters/events/credits.listener.js';
import { CreditsController } from './adapters/http/credits.controller.js';
import { CreditsJobs } from './adapters/jobs/credits.jobs.js';
import { OverdueJobs } from './adapters/jobs/overdue.jobs.js';
import { CreditMemoryRepository } from './adapters/memory/credit-memory.repository.js';
import { CreditPostgresRepository } from './adapters/postgres/credit-postgres.repository.js';
import { CREDIT_REPOSITORY } from './contracts/credit-repository.interface.js';
import { ApplyInstallmentPayment } from './use-cases/apply-installment-payment/apply-installment-payment.js';
import { CancelUnstartedCredits } from './use-cases/cancel-unstarted-credits/cancel-unstarted-credits.js';
import { GetMyCredits } from './use-cases/get-my-credits/get-my-credits.js';
import { GetPortfolio } from './use-cases/get-portfolio/get-portfolio.js';
import { ProcessOverdueCredits } from './use-cases/process-overdue-credits/process-overdue-credits.js';
import { RecordRefund } from './use-cases/record-refund/record-refund.js';
import { RequestCredit } from './use-cases/request-credit/request-credit.js';
import { RequestReturn } from './use-cases/request-return/request-return.js';
import { SendReminders } from './use-cases/send-reminders/send-reminders.js';
import { StartInstallmentPayment } from './use-cases/start-installment-payment/start-installment-payment.js';

@Module({
  imports: [AccountingModule, RiskModule, PaymentsModule, MerchantsModule],
  controllers: [CreditsController],
  providers: [
    RequestCredit,
    StartInstallmentPayment,
    ApplyInstallmentPayment,
    RecordRefund,
    CancelUnstartedCredits,
    ProcessOverdueCredits,
    SendReminders,
    RequestReturn,
    GetMyCredits,
    GetPortfolio,
    CreditsListener,
    CreditsJobs,
    OverdueJobs,
    persisted(
      CREDIT_REPOSITORY,
      CreditMemoryRepository,
      CreditPostgresRepository,
    ),
  ],
})
export class CreditsModule {}
