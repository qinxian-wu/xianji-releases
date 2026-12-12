import { it, expect } from 'vitest';
import { emptyDatabase, saveRecord } from '../../domain/domain';
import { lookup, spendingSeries } from './lookup';
const records = [
  {
    title: 'Coffee',
    date: '2024-02-29',
    kind: 'expense',
    category: '饮品',
    amountCents: 1010,
    note: '下午读书',
  },
  { title: '午餐', date: '2024-02-15', kind: 'expense', category: '餐饮', amountCents: 10101 },
  { title: '书款', date: '2024-03-01', kind: 'income', category: '收入', amountCents: 1010 },
  { title: 'Coffee', date: '2023-12-31', kind: 'expense', category: '饮品', amountCents: 999 },
].reduce((db, input) => saveRecord(db, 'transaction', input).db, emptyDatabase()).transactions;
it('日期、名称、备注和分类可以组合，不区分大小写与全半角', () => {
  const data = lookup(records, ' 饮品  ＣＯＦＦＥＥ   读书 2024-02 ', 'all', '');
  expect(data).toMatchObject({ expense: 1010, income: 0 });
  expect(data?.results).toHaveLength(1);
});
it('精确金额只比较整数分，可跨收支方向且不把小数当作子串', () => {
  expect(lookup(records, '', 'all', '￥１０.１')).toMatchObject({ income: 1010, expense: 1010 });
  expect(lookup(records, '', 'expense', '10.10')?.results).toHaveLength(1);
  expect(lookup(records, '', 'income', '10.10')?.results[0].title).toBe('书款');
  expect(lookup(records, '', 'all', '10')?.results).toHaveLength(0);
});
it('金额非法时不返回伪造的零小计或所有记录', () => {
  for (const bad of ['0', '-1', '1.123', '1e2', '一元', '¥'])
    expect(lookup(records, '', 'all', bad)).toBeNull();
});
it('按日期倒序显示，保持原数组与小计', () => {
  const before = JSON.stringify(records);
  const data = lookup(records, '', 'all', '');
  expect(data?.results.map(t => t.date)).toEqual([
    '2024-03-01',
    '2024-02-29',
    '2024-02-15',
    '2023-12-31',
  ]);
  expect(data).toMatchObject({ income: 1010, expense: 12110 });
  expect(JSON.stringify(records)).toBe(before);
});
it('日视图近七天跨年，周视图从周一到周日', () => {
  const recent = spendingSeries(records, '2024-01-03', 'day');
  expect(recent).toHaveLength(7);
  expect(recent[0].date).toBe('2023-12-28');
  expect(recent[3].expense).toBe(999);
  expect(spendingSeries(records, '2024-01-03', 'week').every(r => !r.count)).toBe(true);
});
it('闰月补齐零日，按月归集收入、支出和笔数，排除上一年', () => {
  const feb = spendingSeries(records, '2024-02-08', 'month');
  expect(feb).toHaveLength(29);
  expect(feb[28]).toMatchObject({ expense: 1010, count: 1 });
  const years = spendingSeries(records, '2024-12-01', 'year');
  expect(years).toHaveLength(12);
  expect(years[1]).toMatchObject({ expense: 11111, income: 0, count: 2 });
  expect(years[2].income).toBe(1010);
  expect(years[11].count).toBe(0);
});
