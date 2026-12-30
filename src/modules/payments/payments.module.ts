import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
import { environment } from '../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import { PaymentsController } from './adapters/http/payments.controller.js';
import { WebhooksController } from './adapters/http/webhooks.controller.js';
import { PaymentsJobs } from './adapters/jobs/payments.jobs.js';
import { ExchangeRatesMemory } from './adapters/memory/exchange-rates-memory.js';
import { PaymentMemoryRepository } from './adapters/memory/payment-memory.repository.js';
import { RefundMemoryRepository } from './adapters/memory/refund-memory.repository.js';
import { WebhookMemoryRepository } from './adapters/memory/webhook-memory.repository.js';
import { PaymentPostgresRepository } from './adapters/postgres/payment-postgres.repository.js';
import { RefundPostgresRepository } from './adapters/postgres/refund-postgres.repository.js';
import { WebhookPostgresRepository } from './adapters/postgres/webhook-postgres.repository.js';
import { MercadoPagoGateway } from './adapters/mercado-pago/mercado-pago.gateway.js';
import { PaymentGatewaysRegistry } from './adapters/payment-gateways.registry.js';
import { PaypalGateway } from './adapters/paypal/paypal.gateway.js';
import { SimulatedController } from './adapters/simulated/simulated.controller.js';
import { SimulatedGateway } from './adapters/simulated/simulated.gateway.js';
import { StripeGateway } from './adapters/stripe/stripe.gateway.js';
import { EXCHANGE_RATES } from './contracts/exchange-rates.interface.js';
import { PAYMENT_GATEWAYS } from './contracts/payment-gateway.interface.js';
import { PAYMENT_REPOSITORY } from './contracts/payment-repository.interface.js';
import { REFUND_REPOSITORY } from './contracts/refund-repository.interface.js';
import { WEBHOOK_REPOSITORY } from './contracts/webhook-repository.interface.js';
import { ChangePaymentMethod } from './use-cases/change-payment-method/change-payment-method.js';
import { DeliverResults } from './use-cases/deliver-results/deliver-results.js';
import { GetPaymentHistory } from './use-cases/get-payment-history/get-payment-history.js';
import { GetPaymentMethods } from './use-cases/get-payment-methods/get-payment-methods.js';
import { ProcessRefunds } from './use-cases/process-refunds/process-refunds.js';
import { ProcessWebhook } from './use-cases/process-webhook/process-webhook.js';
import { RequestRefund } from './use-cases/request-refund/request-refund.js';
import { StartCharge } from './use-cases/start-charge/start-charge.js';
import { VerifyPendingAttempts } from './use-cases/verify-pending-attempts/verify-pending-attempts.js';

@Module({
  controllers: [PaymentsController, WebhooksController, SimulatedController],
  providers: [
    StartCharge,
    ChangePaymentMethod,
    ProcessWebhook,
    VerifyPendingAttempts,
    RequestRefund,
    ProcessRefunds,
    DeliverResults,
    GetPaymentHistory,
    GetPaymentMethods,
    PaymentsJobs,
    {
      provide: SimulatedGateway,
      useFactory: () =>
        new SimulatedGateway({
          baseUrl: `http://localhost:${process.env.PORT ?? 3000}`,
        }),
    },
    {
      provide: PAYMENT_GATEWAYS,
      useFactory: (simulated: SimulatedGateway, clock: Clock) => {
        const { mercadoPago, paypal, stripe } = environment;
        return new PaymentGatewaysRegistry([
          simulated,
          ...(mercadoPago
            ? [
                new MercadoPagoGateway({
                  ...mercadoPago,
                  now: () => clock.now(),
                }),
              ]
            : []),
          ...(paypal
            ? [new PaypalGateway({ ...paypal, now: () => clock.now() })]
            : []),
          ...(stripe
            ? [new StripeGateway({ ...stripe, now: () => clock.now() })]
            : []),
        ]);
      },
      inject: [SimulatedGateway, CLOCK],
    },
    persisted(
      PAYMENT_REPOSITORY,
      PaymentMemoryRepository,
      PaymentPostgresRepository,
    ),
    persisted(
      REFUND_REPOSITORY,
      RefundMemoryRepository,
      RefundPostgresRepository,
    ),
    persisted(
      WEBHOOK_REPOSITORY,
      WebhookMemoryRepository,
      WebhookPostgresRepository,
    ),
    { provide: EXCHANGE_RATES, useClass: ExchangeRatesMemory },
  ],
  exports: [StartCharge, RequestRefund, GetPaymentHistory, DeliverResults],
})
export class PaymentsModule {}
