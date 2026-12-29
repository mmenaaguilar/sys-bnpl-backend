import { Logger } from '@nestjs/common';
import { MemoryEventBus } from '../src/infrastructure/adapters/memory.event-bus.js';
import { MemoryUnitOfWork } from '../src/infrastructure/adapters/memory.unit-of-work.js';
import type { Notification } from '../src/infrastructure/contracts/notifier.interface.js';
import { Money } from '../src/kernel/money/money.js';
import { ExchangeRatesMemory } from '../src/modules/payments/adapters/memory/exchange-rates-memory.js';
import { PaymentMemoryRepository } from '../src/modules/payments/adapters/memory/payment-memory.repository.js';
import { RefundMemoryRepository } from '../src/modules/payments/adapters/memory/refund-memory.repository.js';
import { WebhookMemoryRepository } from '../src/modules/payments/adapters/memory/webhook-memory.repository.js';
import { PaymentGatewaysRegistry } from '../src/modules/payments/adapters/payment-gateways.registry.js';
import { SimulatedGateway } from '../src/modules/payments/adapters/simulated/simulated.gateway.js';
import {
  PAYMENT_CONFIRMED,
  type PaymentConfirmed,
} from '../src/modules/payments/domain/payment/payment.events.js';
import {
  REFUND_COMPLETED,
  type RefundCompleted,
} from '../src/modules/payments/domain/refund/refund.events.js';
import { ChangePaymentMethod } from '../src/modules/payments/use-cases/change-payment-method/change-payment-method.js';
import { GetPaymentHistory } from '../src/modules/payments/use-cases/get-payment-history/get-payment-history.js';
import { ProcessRefunds } from '../src/modules/payments/use-cases/process-refunds/process-refunds.js';
import { ProcessWebhook } from '../src/modules/payments/use-cases/process-webhook/process-webhook.js';
import { RequestRefund } from '../src/modules/payments/use-cases/request-refund/request-refund.js';
import { StartCharge } from '../src/modules/payments/use-cases/start-charge/start-charge.js';
import type { StartChargeInput } from '../src/modules/payments/use-cases/start-charge/start-charge.model.js';
import { VerifyPendingAttempts } from '../src/modules/payments/use-cases/verify-pending-attempts/verify-pending-attempts.js';

export const pen = (cents: number) => Money.of(cents, 'PEN');

export const chargeInput: StartChargeInput = {
  reference: 'installment:credit-1:1',
  customerId: 'customer-1',
  amount: pen(75_00),
  returnUrl: 'http://localhost:4200/return',
  method: 'simulated',
};

/** Arma los casos de uso con repositorios reales y un reloj que se adelanta. */
export function createPayments() {
  Logger.overrideLogger(false);
  let now = new Date('2026-01-10T12:00:00Z');
  const clock = { now: () => new Date(now) };
  const notifications: Notification[] = [];
  const notifier = {
    notify: async (notification: Notification) => {
      notifications.push(notification);
    },
  };

  const unitOfWork = new MemoryUnitOfWork();
  const events = new MemoryEventBus(unitOfWork);
  const confirmed: PaymentConfirmed[] = [];
  const refunded: RefundCompleted[] = [];
  events.subscribe<PaymentConfirmed>(PAYMENT_CONFIRMED, async (event) => {
    confirmed.push(event);
  });
  events.subscribe<RefundCompleted>(REFUND_COMPLETED, async (event) => {
    refunded.push(event);
  });

  const payments = new PaymentMemoryRepository(unitOfWork);
  const refunds = new RefundMemoryRepository(unitOfWork);
  const webhooks = new WebhookMemoryRepository(unitOfWork);
  const rates = new ExchangeRatesMemory();
  const gateway = new SimulatedGateway();
  const other = new SimulatedGateway({ method: 'other' });
  const dollars = new SimulatedGateway({ method: 'dollars', currency: 'USD' });
  const gateways = new PaymentGatewaysRegistry([gateway, other, dollars]);

  const processWebhook = new ProcessWebhook(
    payments,
    refunds,
    webhooks,
    gateways,
    unitOfWork,
    events,
    notifier,
    clock,
  );
  const attempts = async () =>
    (await payments.findByReference(chargeInput.reference))?.attempts ?? [];
  const lastCode = async () => {
    const code = (await attempts()).at(-1)?.gatewayCode;
    if (!code) throw new Error('El último intento no tiene código.');
    return code;
  };

  return {
    unitOfWork,
    payments,
    refunds,
    gateway,
    other,
    dollars,
    confirmed,
    refunded,
    notifications,
    attempts,
    lastCode,
    startCharge: new StartCharge(payments, gateways, rates, unitOfWork, clock),
    changePaymentMethod: new ChangePaymentMethod(
      payments,
      refunds,
      gateways,
      rates,
      unitOfWork,
      events,
      notifier,
      clock,
    ),
    processWebhook,
    verifyPendingAttempts: new VerifyPendingAttempts(
      payments,
      refunds,
      gateways,
      unitOfWork,
      events,
      notifier,
      clock,
    ),
    requestRefund: new RequestRefund(payments, refunds, unitOfWork, clock),
    processRefunds: new ProcessRefunds(
      refunds,
      gateways,
      unitOfWork,
      events,
      notifier,
      clock,
    ),
    getPaymentHistory: new GetPaymentHistory(payments, refunds, webhooks),
    advanceMinutes: (minutes: number) => {
      now = new Date(now.getTime() + minutes * 60_000);
    },
    /** El cliente paga en la pasarela y esta avisa. */
    payAndNotify: async (from = gateway) => {
      const code = await lastCode();
      from.pay(code);
      return processWebhook.execute(from.method, from.createWebhook(code));
    },
  };
}
