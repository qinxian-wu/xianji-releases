import { daySchema, offsetDay } from './domain';
import type { Transaction } from './domain';

export type LedgerPeriod = 'day' | 'week' | 'month' | 'year';
export function ledgerRange(day: string, period: LedgerPeriod): { start: string; end: string } {
  daySchema.parse(day);
  if (period === 'day') return { start: day, end: day };
  if (period === 'week') {
    const start = offsetDay(day, -((new Date(`${day}T12:00`).getDay() + 6) % 7));
    return { start, end: offsetDay(start, 6) };
  }
  if (period === 'year')
    return { start: `${day.slice(0, 4)}-01-01`, end: `${day.slice(0, 4)}-12-31` };
  const start = `${day.slice(0, 7)}-01`;
  return { start, end: offsetDay(offsetDay(start, 32).slice(0, 7) + '-01', -1) };
}
export function periodTransactions(records: Transaction[], day: string, period: LedgerPeriod) {
  const { start, end } = ledgerRange(day, period);
  return records.filter(record => record.date >= start && record.date <= end);
}
export function replaceLedgerMonth(day: string, month: string) {
  const lastDay = ledgerRange(`${month}-01`, 'month').end.slice(8);
  return `${month}-${String(Math.min(Number(day.slice(8)), Number(lastDay))).padStart(2, '0')}`;
}
export function shiftLedgerDay(day: string, period: LedgerPeriod, direction: -1 | 1): string {
  if (period === 'day' || period === 'week')
    return offsetDay(day, direction * (period === 'week' ? 7 : 1));
  const date = new Date(`${day.slice(0, 7)}-01T12:00`);
  date.setMonth(date.getMonth() + direction * (period === 'year' ? 12 : 1));
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return replaceLedgerMonth(day, month);
}
