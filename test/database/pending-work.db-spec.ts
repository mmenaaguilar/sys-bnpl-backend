import pg from 'pg';
import { MemoryUnitOfWork } from '../../src/infrastructure/adapters/memory.unit-of-work.js';
import { PostgresDatabase } from '../../src/infrastructure/adapters/postgres/postgres.database.js';
import { Money } from '../../src/kernel/money/money.js';
import { AccountPostgresRepository } from '../../src/modules/auth/adapters/postgres/account-postgres.repository.js';
import { LoginCodePostgresRepository } from '../../src/modules/auth/adapters/postgres/login-code-postgres.repository.js';
import { PasswordAttemptsPostgresRepository } from '../../src/modules/auth/adapters/postgres/password-attempts-postgres.repository.js';
import { SessionPostgresRepository } from '../../src/modules/auth/adapters/postgres/session-postgres.repository.js';
import { Account } from '../../src/modules/auth/domain/account/account.js';
import { LoginCode } from '../../src/modules/auth/domain/login-code/login-code.js';
import { PasswordAttempts } from '../../src/modules/auth/domain/password-attempts/password-attempts.js';
import { CreditMemoryRepository } from '../../src/modules/credits/adapters/memory/credit-memory.repository.js';
import { CreditPostgresRepository } from '../../src/modules/credits/adapters/postgres/credit-postgres.repository.js';
import { Credit } from '../../src/modules/credits/domain/credit/credit.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const DAY_MS = 86_400_000;
const page = { after: '', limit: 1000 };

describe('Trabajo pendiente en PostgreSQL', () => {
  let database: PostgresDatabase;
  let stored: CreditPostgresRepository;
  const bought = new Date('2026-01-10T15:00:00Z');
  const after = (days: number, hours = 0) =>
    new Date(bought.getTime() + days * DAY_MS + hours * 3_600_000);

  beforeEach(() => {
    database = new PostgresDatabase(process.env.DATABASE_URL ?? '');
    stored = new CreditPostgresRepository(database);
  });

  afterEach(() => database.onApplicationShutdown());

  const buy = (id: string) =>
    Credit.create({
      id,
      customerId: 'ana',
      merchantId: 'demo-store',
      merchantName: 'Tienda',
      orderId: `order-${id}`,
      description: 'Zapatillas',
      total: pen(300_00),
      terms: {
        installmentDueDays: [0, 15, 30, 45],
        lateFeePerInstallment: pen(5_00),
        maxLateFeePerCredit: pen(15_00),
        writeOffAfterDays: 60,
      },
      createdAt: bought,
    });

  it('elige los mismos créditos que las reglas del dominio', async () => {
    const memory = new CreditMemoryRepository(new MemoryUnitOfWork());
    const credits: Credit[] = [buy('sin-iniciar')];
    for (let paid = 1; paid <= 4; paid++) {
      for (const reviewed of [undefined, 13, 15, 16, 31, 77, 120]) {
        const credit = buy(`${paid}-pagadas-revisado-${reviewed}`);
        for (let number = 1; number <= paid; number++) {
          credit.payInstallment(number, pen(75_00), bought);
        }
        if (reviewed !== undefined) {
          credit.takeReminders(after(reviewed), 3);
          credit.updateOverdue(after(reviewed));
          credit.writeOff(after(reviewed));
        }
        credits.push(credit);
      }
    }
    const returned = buy('devuelto');
    returned.payInstallment(1, pen(75_00), bought);
    returned.returnPurchase(bought);
    for (const credit of [...credits, returned]) {
      await memory.save(credit);
      await stored.save(credit);
    }

    let chosen = 0;
    for (let day = 0; day <= 130; day++) {
      for (const hours of [0, 13.99, 14]) {
        const now = after(day, hours);
        const overdue = await memory.findNewlyOverdue(now, page);
        const reminders = await memory.findToRemind(now, 3, page);
        expect(await stored.findNewlyOverdue(now, page)).toEqual(overdue);
        expect(await stored.findToRemind(now, 3, page)).toEqual(reminders);
        chosen += overdue.length + reminders.length;
      }
    }
    expect(chosen).toBeGreaterThan(0);
    for (const until of [after(0, -1), bought]) {
      expect(await stored.findNotStarted(until, page)).toEqual(
        await memory.findNotStarted(until, page),
      );
    }
  });

  it('borra solo sesiones, códigos e intentos vencidos', async () => {
    const sessions = new SessionPostgresRepository(database);
    const codes = new LoginCodePostgresRepository(database);
    const attempts = new PasswordAttemptsPostgresRepository(database);
    await new AccountPostgresRepository(database).save(
      Account.create({
        id: 'nora',
        email: 'nora@example.com',
        role: 'customer',
        createdAt: bought,
      }),
    );
    for (const [key, date] of [
      ['old', bought],
      ['new', after(1)],
    ] as const) {
      const base = { expiresAt: date, attempts: 0, sentAt: [bought] };
      await sessions.add({
        tokenHash: key,
        accountId: 'nora',
        openedAt: bought,
        expiresAt: date,
      });
      await codes.save(LoginCode.restore({ email: key, ...base }));
      await attempts.save(
        PasswordAttempts.restore({ email: key, dates: [bought, date] }),
      );
    }
    await sessions.deleteExpired(bought);
    await codes.deleteExpired(bought);
    await attempts.deleteUnusedSince(bought);

    expect(await sessions.find('old')).toBeUndefined();
    expect(await codes.findByEmail('old')).toBeUndefined();
    expect(await attempts.findByEmail('old')).toBeUndefined();
    expect(await sessions.find('new')).toBeDefined();
    expect(await codes.findByEmail('new')).toBeDefined();
    expect(await attempts.findByEmail('new')).toBeDefined();
  });

  it('con 20 000 compras sin nada pendiente responde sin recorrerlas', async () => {
    const client = new pg.Client({
      connectionString: process.env.DATABASE_URL,
    });
    await client.connect();
    try {
      await client.query(`
        INSERT INTO credits.credits OVERRIDING SYSTEM VALUE
        SELECT i, 'c' || i, 'ana', 'm', 'M', 'o' || i, 'd', 30000, 'PEN',
          '{0,15,30,45}', 500, 1500, 60, 'active', '2026-01-10', NULL
        FROM generate_series(1, 20000) i`);
      await client.query(`
        INSERT INTO credits.installments
        SELECT 'c' || i, n, 7500, 0,
          '2026-01-11T04:59:59.999Z'::timestamptz + n * interval '360 hours',
          'pending', NULL, '{}'
        FROM generate_series(1, 20000) i, generate_series(1, 4) n`);
      await client.query('ANALYZE');
    } finally {
      await client.end();
    }

    const start = performance.now();
    expect(await stored.findNewlyOverdue(bought, page)).toEqual([]);
    expect(await stored.findToRemind(bought, 3, page)).toEqual([]);
    expect(await stored.findNotStarted(bought, page)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(500);

    const [plan] = await database.query<{ 'QUERY PLAN': unknown }>(
      `EXPLAIN (FORMAT JSON) SELECT credit_id FROM credits.installments
       WHERE status IN ('pending', 'overdue') AND due_at < $1`,
      [bought],
    );
    expect(JSON.stringify(plan)).toContain('installments_unpaid');
  });
});
