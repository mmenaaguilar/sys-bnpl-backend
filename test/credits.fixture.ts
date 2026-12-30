import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/infrastructure/contracts/clock.interface.js';
import {
  type Notification,
  NOTIFIER,
} from '../src/infrastructure/contracts/notifier.interface.js';
import { Money } from '../src/kernel/money/money.js';
import { AccountingService } from '../src/modules/accounting/index.js';
import { CreditsJobs } from '../src/modules/credits/adapters/jobs/credits.jobs.js';
import { OverdueJobs } from '../src/modules/credits/adapters/jobs/overdue.jobs.js';
import { GetMyCredits } from '../src/modules/credits/use-cases/get-my-credits/get-my-credits.js';
import { RequestCredit } from '../src/modules/credits/use-cases/request-credit/request-credit.js';
import { StartInstallmentPayment } from '../src/modules/credits/use-cases/start-installment-payment/start-installment-payment.js';
import { MerchantsService } from '../src/modules/merchants/index.js';
import { PaymentsJobs } from '../src/modules/payments/adapters/jobs/payments.jobs.js';
import { SimulatedGateway } from '../src/modules/payments/adapters/simulated/simulated.gateway.js';
import { ProcessWebhook } from '../src/modules/payments/use-cases/process-webhook/process-webhook.js';
import { allowUserHeaders } from './header.authenticator.js';

export const STORE = 'demo-store';
export const pen = (cents: number) => Money.of(cents, 'PEN');

/** Arranca la aplicación completa con un reloj que se adelanta. */
export async function createCredits() {
  vi.stubEnv('DEMO_MERCHANT_KEY', 'test-key');
  vi.stubEnv('DEMO_MERCHANT_WEBHOOK_SECRET', 'test-secret');
  let now = new Date('2026-01-10T15:00:00Z');
  const notifications: Notification[] = [];
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CLOCK)
    .useValue({ now: () => new Date(now) })
    .overrideProvider(NOTIFIER)
    .useValue({
      notify: async (notification: Notification) => {
        notifications.push(notification);
      },
    })
    .compile();
  const app = module.createNestApplication<INestApplication<App>>({
    rawBody: true,
  });
  Logger.overrideLogger(false);
  allowUserHeaders(app);
  await app.init();

  const gateway = app.get(SimulatedGateway);
  const merchants = app.get(MerchantsService);
  let orders = 0;

  const registerOrder = async (cents = 300_00) => {
    const store = await merchants.authenticate('test-key');
    if (!store) throw new Error('No existe la tienda de prueba.');
    orders += 1;
    const { orderId } = await merchants.registerOrder(store, {
      merchantOrderId: `A-${orders}`,
      amount: pen(cents),
      description: 'Zapatillas',
      successUrl: 'http://localhost:4300/ok',
      cancelUrl: 'http://localhost:4300/cancel',
    });
    return orderId;
  };
  const requestFor = (customerId: string, orderId: string) =>
    app.get(RequestCredit).execute({ customerId, orderId, acceptsTerms: true });
  const requestCredit = async (customerId = 'ana', cents?: number) => {
    const orderId = await registerOrder(cents);
    return { orderId, creditId: await requestFor(customerId, orderId) };
  };
  /** Abre el cobro de una cuota y devuelve su código en la pasarela. */
  const openPayment = async (
    creditId: string,
    number: number,
    customerId = 'ana',
  ) => {
    const outcome = await app
      .get(StartInstallmentPayment)
      .execute({ creditId, customerId, number, method: 'simulated' });
    if (outcome.status !== 'ready') throw new Error(outcome.status);
    return outcome.paymentUrl.split('/').at(-1) ?? '';
  };
  const deliver = (webhook: ReturnType<SimulatedGateway['createWebhook']>) =>
    app.get(ProcessWebhook).execute('simulated', webhook);
  const sendWebhook = (code: string) => deliver(gateway.createWebhook(code));
  const payInstallment = async (
    creditId: string,
    number: number,
    customerId?: string,
  ) => {
    const code = await openPayment(creditId, number, customerId);
    gateway.pay(code);
    await sendWebhook(code);
    return code;
  };

  return {
    app,
    gateway,
    merchants,
    notifications,
    registerOrder,
    requestFor,
    requestCredit,
    deliver,
    openPayment,
    sendWebhook,
    payInstallment,
    runJobs: async () => {
      await app.get(CreditsJobs).run();
      await app.get(OverdueJobs).run();
    },
    runPaymentJobs: () => app.get(PaymentsJobs).run(),
    creditOf: async (creditId: string, customerId = 'ana') => {
      const credit = await app.get(GetMyCredits).findOne(customerId, creditId);
      if (!credit) throw new Error('El crédito no existe.');
      return credit;
    },
    /** Saldo de cada cuenta en céntimos: debe menos haber, sin las que dan cero. */
    balances: async () => {
      const all = await app.get(AccountingService).getBalances();
      return Object.fromEntries(
        all
          .map(({ account, debit, credit }) => [
            account,
            debit.cents - credit.cents,
          ])
          .filter(([, cents]) => cents !== 0),
      );
    },
    advanceMinutes: (minutes: number) => {
      now = new Date(now.getTime() + minutes * 60_000);
    },
    advanceDays: (days: number) => {
      now = new Date(now.getTime() + days * 86_400_000);
    },
    close: async () => {
      vi.unstubAllEnvs();
      await app.close();
    },
  };
}
