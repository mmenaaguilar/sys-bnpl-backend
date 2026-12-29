import pg from 'pg';
import { PostgresDatabase } from '../../src/infrastructure/adapters/postgres/postgres.database.js';
import { Money } from '../../src/kernel/money/money.js';
import { AccountPostgresRepository } from '../../src/modules/auth/adapters/postgres/account-postgres.repository.js';
import { Account } from '../../src/modules/auth/domain/account/account.js';
import { PaymentPostgresRepository } from '../../src/modules/payments/adapters/postgres/payment-postgres.repository.js';
import { ExchangeRate } from '../../src/modules/payments/domain/payment/exchange-rate.js';
import { Payment } from '../../src/modules/payments/domain/payment/payment.js';
import { RiskService } from '../../src/modules/risk/index.js';
import { createCredits } from '../credits.fixture.js';

type App = Awaited<ReturnType<typeof createCredits>>;

describe('Persistencia en PostgreSQL', () => {
  let client: pg.Client;
  const apps: App[] = [];
  const start = async () => {
    const app = await createCredits();
    apps.push(app);
    return app;
  };
  const count = async (table: string) =>
    (await client.query(`SELECT count(*)::int AS total FROM ${table}`)).rows[0]
      .total;

  beforeEach(async () => {
    client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
  });

  afterEach(async () => {
    for (const app of apps.splice(0)) await app.close();
    await client.end();
  });

  it('al reiniciar encuentra la compra, los puntos y la contabilidad', async () => {
    const before = await start();
    const { creditId } = await before.requestCredit();
    await before.payInstallment(creditId, 1);
    const saved = {
      credit: await before.creditOf(creditId),
      balances: await before.balances(),
      profile: await before.app.get(RiskService).getProfile('ana'),
    };
    expect(await count('credits.installments')).toBe(4);
    apps.pop();
    await before.close();

    const after = await start();
    expect(await after.creditOf(creditId)).toEqual(saved.credit);
    expect(await after.balances()).toEqual(saved.balances);
    expect(await after.app.get(RiskService).getProfile('ana')).toEqual(
      saved.profile,
    );
    await after.payInstallment(creditId, 2);
    expect((await after.creditOf(creditId)).installments[1]?.status).toBe(
      'paid',
    );
  });

  it('dos compras a la vez no superan el cupo, ni desde dos servidores', async () => {
    const [one, two] = [await start(), await start()];
    const orders = [];
    for (let index = 0; index < 4; index++) {
      orders.push(await one.registerOrder());
    }
    const results = await Promise.allSettled(
      orders.map((orderId, index) =>
        (index % 2 ? one : two).requestFor('ana', orderId),
      ),
    );

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        expect(result.reason).not.toBeInstanceOf(pg.DatabaseError);
      }
    }
    expect(await count('credits.credits')).toBe(1);
    expect(await count('risk.reservations')).toBe(1);
  });

  it('avisos simultáneos del mismo pago lo aplican una sola vez', async () => {
    const [one, two] = [await start(), await start()];
    const { creditId } = await one.requestCredit();
    const code = await one.openPayment(creditId, 1);
    one.gateway.pay(code);
    const webhook = one.gateway.createWebhook(code);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => one.deliver(webhook)),
    );

    expect(results.filter((result) => result === 'processed')).toHaveLength(1);
    expect((await two.creditOf(creditId)).installments[0]?.status).toBe('paid');
    const { rows } = await client.query(
      `SELECT count(*)::int AS total FROM accounting.entries
       WHERE reference LIKE 'installment-paid:%'`,
    );
    expect(rows[0].total).toBe(1);
  });

  it('muchos clientes compran y pagan a la vez sin estorbarse', async () => {
    const app = await start();
    const customers = Array.from({ length: 25 }, (_, index) => `c-${index}`);
    await Promise.all(
      customers.map(async (customer) => {
        const { creditId } = await app.requestCredit(customer);
        await app.payInstallment(creditId, 1, customer);
      }),
    );

    const { rows } = await client.query(
      `SELECT count(*)::int AS total FROM credits.credits WHERE status = 'active'`,
    );
    expect(rows[0].total).toBe(25);
    expect((await app.balances()).cash).toBe(25 * (75_00 - 276_00));
  });

  it('si algo falla a la mitad no queda nada de esa operación', async () => {
    const app = await start();
    const { creditId } = await app.requestCredit();
    await client.query(`
      CREATE FUNCTION public.fail() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'disco lleno'; END $$;
      CREATE TRIGGER fail BEFORE INSERT ON accounting.lines
      FOR EACH ROW EXECUTE FUNCTION public.fail()`);
    try {
      await app.payInstallment(creditId, 1);
      expect((await app.creditOf(creditId)).status).toBe('pending');
      expect(await count('accounting.entries')).toBe(0);
      expect(await count('merchants.settlements')).toBe(0);
    } finally {
      await client.query('DROP FUNCTION public.fail CASCADE');
    }

    await app.runJobs();
    expect((await app.creditOf(creditId)).status).toBe('active');
  });

  it('un asiento no se puede editar ni borrar', async () => {
    const app = await start();
    const { creditId } = await app.requestCredit();
    await app.payInstallment(creditId, 1);

    await expect(
      client.query(`UPDATE accounting.entries SET concept = 'otro'`),
    ).rejects.toThrow('no se edita');
    await expect(client.query('DELETE FROM accounting.lines')).rejects.toThrow(
      'no se edita',
    );
  });

  it('conserva cada dato de una cuenta y de un pago', async () => {
    const database = new PostgresDatabase(process.env.DATABASE_URL ?? '');
    const now = new Date('2026-01-10T15:00:00.123Z');
    const account = Account.restore({
      id: 'nora',
      email: 'nora@example.com',
      role: 'customer',
      createdAt: now,
      profile: { name: 'Nora Ñahui', dni: '40000009' },
      passwordHash: 'hash',
      identities: [{ provider: 'google', subject: '1' }],
    });
    const payment = Payment.create({
      reference: 'installment:c:1',
      customerId: 'nora',
      amount: Money.of(75_00, 'PEN'),
      returnUrl: 'http://localhost:4200/',
    });
    payment.startAttempt({
      id: 'attempt-1',
      method: 'paypal',
      exchangeRate: ExchangeRate.of('PEN', 'USD', 3_7500),
      startedAt: now,
      expiresAt: new Date(now.getTime() + 600_000),
    });
    payment.registerCharge('attempt-1', {
      status: 'created',
      gatewayCode: 'code',
      paymentUrl: 'https://paypal.test',
    });
    const accounts = new AccountPostgresRepository(database);
    const payments = new PaymentPostgresRepository(database);
    try {
      await accounts.save(account);
      await payments.save(payment);
      const identity = { provider: 'google', subject: '1' };

      for (const found of [
        await accounts.findById('nora'),
        await accounts.findByEmail('nora@example.com'),
        await accounts.findByDni('40000009'),
        await accounts.findByIdentity(identity),
      ]) {
        expect(found?.toData()).toEqual(account.toData());
      }
      expect((await payments.findByAttempt('attempt-1'))?.toData()).toEqual(
        payment.toData(),
      );
      const page = { after: '', limit: 10 };
      const expiresAt = new Date(now.getTime() + 600_000);
      expect(await payments.findToVerify(now, page)).toEqual([]);
      expect(await payments.findToVerify(expiresAt, page)).toEqual([
        'installment:c:1',
      ]);
    } finally {
      await database.onApplicationShutdown();
    }
  });
});
