import { MemoryUnitOfWork } from '../../infrastructure/adapters/memory.unit-of-work.js';
import { Money } from '../../kernel/money/money.js';
import {
  AccountingService,
  type RecordEntryInput,
} from './accounting.service.js';
import { JournalEntryMemoryRepository } from './adapters/memory/journal-entry-memory.repository.js';
import {
  InvalidJournalEntryError,
  JournalEntryNotFoundError,
  ReferenceAlreadyUsedError,
  UnbalancedJournalEntryError,
} from './domain/journal-entry/journal-entry.errors.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const now = new Date('2026-01-10T12:00:00Z');

const sale: RecordEntryInput = {
  concept: 'Venta en cuotas',
  reference: 'sale:credit-1',
  lines: [
    { account: 'installments-receivable', side: 'debit', amount: pen(100_00) },
    { account: 'merchants-payable', side: 'credit', amount: pen(92_00) },
    { account: 'commission-income', side: 'credit', amount: pen(8_00) },
  ],
};

const payment: RecordEntryInput = {
  concept: 'Pago de cuota',
  reference: 'installment-paid:credit-1:1',
  lines: [
    { account: 'cash', side: 'debit', amount: pen(25_00) },
    { account: 'installments-receivable', side: 'credit', amount: pen(25_00) },
  ],
};

describe('AccountingService', () => {
  let unitOfWork: MemoryUnitOfWork;
  let repository: JournalEntryMemoryRepository;
  let accounting: AccountingService;

  beforeEach(() => {
    unitOfWork = new MemoryUnitOfWork();
    repository = new JournalEntryMemoryRepository(unitOfWork);
    accounting = new AccountingService(repository, unitOfWork, {
      now: () => now,
    });
  });

  it('registra el asiento con la fecha del reloj', async () => {
    await accounting.record(sale);

    const entry = await repository.findByReference(sale.reference);
    expect(entry?.date).toEqual(now);
    expect(entry?.lines).toEqual(sale.lines);
  });

  it('no guarda un asiento que no cuadra', async () => {
    const lines = sale.lines.slice(0, 2);

    await expect(accounting.record({ ...sale, lines })).rejects.toThrow(
      UnbalancedJournalEntryError,
    );
    expect(await repository.findAll()).toHaveLength(0);
  });

  it('la misma operación repetida, incluso a la vez, se registra una sola vez', async () => {
    await Promise.all([accounting.record(sale), accounting.record(sale)]);
    await accounting.record(sale);

    expect(await repository.findAll()).toHaveLength(1);
  });

  it('rechaza una referencia usada con otros montos', async () => {
    await accounting.record(sale);

    await expect(
      accounting.record({ ...payment, reference: sale.reference }),
    ).rejects.toThrow(ReferenceAlreadyUsedError);
  });

  it('anula una sola vez y deja las cuentas compensadas', async () => {
    await accounting.record(payment);
    await accounting.reverse(payment.reference);
    await accounting.reverse(payment.reference);

    expect(await repository.findAll()).toHaveLength(2);
    expect(await accounting.getBalances()).toEqual([
      { account: 'cash', debit: pen(25_00), credit: pen(25_00) },
      {
        account: 'installments-receivable',
        debit: pen(25_00),
        credit: pen(25_00),
      },
    ]);
  });

  it('no anula un asiento inexistente ni una anulación', async () => {
    await expect(accounting.reverse('no-existe')).rejects.toThrow(
      JournalEntryNotFoundError,
    );

    await accounting.record(sale);
    await accounting.reverse(sale.reference);
    await expect(
      accounting.reverse(`reversal:${sale.reference}`),
    ).rejects.toThrow(InvalidJournalEntryError);
  });

  it('suma el debe y el haber de cada cuenta', async () => {
    await accounting.record(sale);
    await accounting.record(payment);

    expect(await accounting.getBalances()).toEqual([
      {
        account: 'installments-receivable',
        debit: pen(100_00),
        credit: pen(25_00),
      },
      { account: 'merchants-payable', debit: pen(0), credit: pen(92_00) },
      { account: 'commission-income', debit: pen(0), credit: pen(8_00) },
      { account: 'cash', debit: pen(25_00), credit: pen(0) },
    ]);
  });

  it('no mezcla monedas en los totales', async () => {
    const usd = Money.of(10_00, 'USD');
    await accounting.record(payment);
    await accounting.record({
      concept: 'Pago en dólares',
      reference: 'installment-paid:credit-2:1',
      lines: [
        { account: 'cash', side: 'debit', amount: usd },
        { account: 'installments-receivable', side: 'credit', amount: usd },
      ],
    });

    const cash = (await accounting.getBalances()).filter(
      ({ account }) => account === 'cash',
    );
    expect(cash.map(({ debit }) => debit)).toEqual([pen(25_00), usd]);
  });

  it('se deshace si falla la operación que lo contiene', async () => {
    const failing = unitOfWork.run(async () => {
      await accounting.record(sale);
      throw new Error('fallo');
    });

    await expect(failing).rejects.toThrow('fallo');
    expect(await repository.findAll()).toHaveLength(0);
  });
});
