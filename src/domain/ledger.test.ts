import { expect, it } from 'vitest';
import { emptyDatabase, saveRecord } from './domain';
import { ledgerRange, periodTransactions, shiftLedgerDay } from './ledger';

it('周一至周日包含跨月与跨年记录，排除相邻周', () => {
  expect(ledgerRange('2027-01-01', 'week')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
  expect(ledgerRange('2027-01-03', 'week')).toEqual(ledgerRange('2026-12-28', 'week'));
  let db = emptyDatabase();
  for (const date of ['2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04'])
    db = saveRecord(db, 'transaction', {
      title: date,
      date,
      category: '餐饮',
      kind: 'expense',
      amountCents: 123,
    }).db;
  expect(periodTransactions(db.transactions, '2027-01-01', 'week').map(r => r.date)).toEqual([
    '2026-12-28',
    '2027-01-03',
  ]);
});
it('日月年边界、闰年二月和整数金额保持准确', () => {
  expect(ledgerRange('2024-02-29', 'month')).toEqual({ start: '2024-02-01', end: '2024-02-29' });
  expect(ledgerRange('2026-02-10', 'month').end).toBe('2026-02-28');
  expect(ledgerRange('2026-12-31', 'year')).toEqual({ start: '2026-01-01', end: '2026-12-31' });
  let db = emptyDatabase();
  for (const date of ['2025-12-31', '2026-01-01', '2026-02-28', '2027-01-01'])
    db = saveRecord(db, 'transaction', {
      title: date,
      date,
      category: '工资',
      kind: 'income',
      amountCents: 2810,
    }).db;
  expect(periodTransactions(db.transactions, '2026-02-28', 'day')).toHaveLength(1);
  expect(periodTransactions(db.transactions, '2026-02-28', 'month')).toHaveLength(1);
  expect(
    periodTransactions(db.transactions, '2026-02-28', 'year').reduce(
      (sum, r) => sum + r.amountCents,
      0,
    ),
  ).toBe(5620);
  expect(periodTransactions(db.transactions, '2028-02-29', 'month')).toHaveLength(0);
});
it('前后周期跳转保留日期，月末和闰日正确收敛', () => {
  expect(shiftLedgerDay('2026-01-31', 'month', 1)).toBe('2026-02-28');
  expect(shiftLedgerDay('2024-02-29', 'year', 1)).toBe('2025-02-28');
  expect(shiftLedgerDay('2026-12-31', 'month', 1)).toBe('2027-01-31');
  expect(shiftLedgerDay('2027-01-01', 'week', -1)).toBe('2026-12-25');
  expect(shiftLedgerDay('2027-01-01', 'day', -1)).toBe('2026-12-31');
});
