import { offsetDay, parseYuan } from '../../domain/domain';
import type { Transaction } from '../../domain/domain';
import { ledgerRange } from '../../domain/ledger';
import type { LedgerPeriod } from '../../domain/ledger';
import { localMatch } from '../../domain/search';

export type Direction = Transaction['kind'] | 'all';
export function lookup(
  records: Transaction[],
  query: string,
  direction: Direction,
  amount: string,
) {
  const matches = localMatch(query);
  const raw = amount.normalize('NFKC').trim();
  let exact: number | undefined;
  if (raw) {
    try {
      exact = parseYuan(raw.replace(/^¥/, ''));
    } catch {
      return null;
    }
  }
  const results = records.filter(
    t =>
      (direction === 'all' || direction === t.kind) &&
      (exact === undefined || t.amountCents === exact) &&
      matches(t.title, t.category, t.note, t.date),
  );
  results.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const total = { income: 0, expense: 0 };
  results.forEach(t => {
    total[t.kind] += t.amountCents;
  });
  return { results, ...total };
}

/** In the day view show the trailing week. Year buckets are calendar months. */
export function spendingSeries(records: Transaction[], day: string, period: LedgerPeriod) {
  const yearly = period === 'year';
  const { start, end } =
    period === 'day' ? { start: offsetDay(day, -6), end: day } : ledgerRange(day, period);
  const rows = new Map<string, { date: string; income: number; expense: number; count: number }>();
  if (yearly) {
    for (let month = 1; month <= 12; month++) {
      const key = day.slice(0, 5) + String(month).padStart(2, '0');
      rows.set(key, { date: key + '-01', expense: 0, income: 0, count: 0 });
    }
  } else {
    for (let d = start; d <= end && rows.size < 31; d = offsetDay(d, 1)) {
      rows.set(d, { date: d, expense: 0, income: 0, count: 0 });
      if (d === end) break;
    }
  }
  for (const record of records) {
    const row = rows.get(yearly ? record.date.slice(0, 7) : record.date);
    if (row) {
      row[record.kind] += record.amountCents;
      row.count++;
    }
  }
  return [...rows.values()];
}
