import { Money } from '../../../../kernel/money/money.js';
import {
  InvalidJournalEntryError,
  UnbalancedJournalEntryError,
} from './journal-entry.errors.js';
import { JournalEntry } from './journal-entry.js';
import type { JournalEntryData, JournalLine } from './journal-entry.model.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const date = new Date('2026-01-10T12:00:00Z');

const sale: JournalLine[] = [
  { account: 'installments-receivable', side: 'debit', amount: pen(100_00) },
  { account: 'merchants-payable', side: 'credit', amount: pen(92_00) },
  { account: 'commission-income', side: 'credit', amount: pen(8_00) },
];

const record = (changes: Partial<JournalEntryData> = {}) =>
  JournalEntry.record({
    id: 'entry-1',
    date,
    concept: 'Venta en cuotas',
    reference: 'sale:credit-1',
    lines: sale,
    ...changes,
  });

describe('JournalEntry', () => {
  it('registra un asiento que cuadra', () => {
    const entry = record();

    expect(entry.reference).toBe('sale:credit-1');
    expect(entry.date).toEqual(date);
    expect(entry.lines).toEqual(sale);
  });

  it('rechaza un asiento que no cuadra', () => {
    expect(() => record({ lines: sale.slice(0, 2) })).toThrow(
      UnbalancedJournalEntryError,
    );
  });

  it('rechaza un debe y un haber en monedas distintas', () => {
    const lines: JournalLine[] = [
      { account: 'cash', side: 'debit', amount: Money.of(100, 'USD') },
      { account: 'installments-receivable', side: 'credit', amount: pen(100) },
    ];

    expect(() => record({ lines })).toThrow(UnbalancedJournalEntryError);
  });

  it.each<[string, Partial<JournalEntryData>]>([
    ['sin movimientos', { lines: [] }],
    ['solo con debe', { lines: sale.slice(0, 1) }],
    [
      'con un movimiento en cero',
      { lines: [...sale, { account: 'cash', side: 'debit', amount: pen(0) }] },
    ],
    ['sin concepto', { concept: ' ' }],
    ['sin referencia', { reference: '' }],
    ['con el prefijo reservado', { reference: 'reversal:x' }],
  ])('rechaza un asiento %s', (_case, changes) => {
    expect(() => record(changes)).toThrow(InvalidJournalEntryError);
  });

  it('no cambia aunque se modifiquen los datos recibidos o devueltos', () => {
    const lines = [...sale];
    const receivedDate = new Date(date);
    const entry = record({ lines, date: receivedDate });

    lines.pop();
    receivedDate.setFullYear(2000);
    entry.date.setFullYear(2000);

    expect(entry.lines).toHaveLength(3);
    expect(entry.date).toEqual(date);
    expect(() => (entry.lines as JournalLine[]).pop()).toThrow(TypeError);
    expect(() => Object.assign(entry, { concept: 'otro' })).toThrow(TypeError);
  });

  it('se anula con un asiento contrario, sin modificar el original', () => {
    const entry = record();
    const later = new Date('2026-01-20T12:00:00Z');
    const reversal = entry.reverse('entry-2', later);

    expect(reversal.id).toBe('entry-2');
    expect(reversal.date).toEqual(later);
    expect(reversal.reference).toBe('reversal:sale:credit-1');
    expect(reversal.lines.map(({ side }) => side)).toEqual([
      'credit',
      'debit',
      'debit',
    ]);
    expect(entry.lines).toEqual(sale);
  });

  it('no permite anular una anulación', () => {
    const reversal = record().reverse('entry-2', date);

    expect(() => reversal.reverse('entry-3', date)).toThrow(
      InvalidJournalEntryError,
    );
  });
});
