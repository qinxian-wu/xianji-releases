import type { Database, Event, Task, Transaction } from './domain';
import { offsetDay } from './domain';
export type DistributionRow = { id: string; label: string; value: number; count: number };
export function distribution<T>(
  rows: T[],
  label: (row: T) => string,
  value: (row: T) => number,
): DistributionRow[] {
  const groups = new Map<string, DistributionRow>();
  for (const row of rows) {
    const amount = value(row);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const name = label(row) || '未分类';
    const item = groups.get(name) ?? { id: name, label: name, value: 0, count: 0 };
    item.value += amount;
    item.count++;
    groups.set(name, item);
  }
  return [...groups.values()].sort(
    (a, b) => b.value - a.value || a.label.localeCompare(b.label, 'zh-CN'),
  );
}
export const expenseDistribution = (records: Transaction[]) =>
  distribution(
    records.filter(r => r.kind === 'expense'),
    r => r.category,
    r => r.amountCents,
  );
export const taskDistribution = (tasks: Task[]) =>
  distribution(
    tasks,
    t => (t.status === 'done' ? '已完成' : '待完成'),
    () => 1,
  );
/** Clip cross-midnight events to the selected local day; overlaps remain additive. */
export function eventMinutes(event: Event, day: string) {
  return Math.max(
    0,
    (Math.min(new Date(event.end).getTime(), new Date(offsetDay(day, 1) + 'T00:00').getTime()) -
      Math.max(new Date(event.start).getTime(), new Date(day + 'T00:00').getTime())) /
      60000,
  );
}
export const calendarDistribution = (events: Event[], day: string) =>
  distribution(
    events,
    e => e.category,
    e => eventMinutes(e, day),
  );
export type TutorDimension = 'source' | 'category';
export function tutoringHours(
  db: Database,
  from: string,
  to: string,
  dimension: TutorDimension,
  projectId?: string,
) {
  const projects = new Map(db.tutoring.projects.map(p => [p.id, p]));
  const sessions = db.tutoring.sessions.filter(s => {
    const day = s.start?.slice(0, 10) ?? s.due;
    return (
      s.kind === 'lesson' &&
      s.status === 'done' &&
      s.actualMinutes !== null &&
      !!day &&
      day >= from &&
      day <= to &&
      (!projectId || s.projectId === projectId)
    );
  });
  return distribution(
    sessions,
    s => {
      const p = projects.get(s.projectId);
      return (dimension === 'source' ? p?.organization : p?.category) || '未分类';
    },
    s => s.actualMinutes ?? 0,
  );
}
export function incomeEntries(
  db: Database,
  from: string,
  to: string,
  dimension: 'category' | 'source',
  ledgerEnabled = true,
) {
  const payments = new Map(db.tutoring.payments.map(p => [p.transactionId, p]));
  const sessions = new Map(db.tutoring.sessions.map(s => [s.id, s]));
  const projects = new Map(db.tutoring.projects.map(p => [p.id, p]));
  const rows = db.transactions.filter(
    t =>
      t.kind === 'income' &&
      t.date >= from &&
      t.date <= to &&
      (ledgerEnabled || payments.has(t.id)),
  );
  return rows.map(record => {
    const payment = payments.get(record.id);
    const session = payment ? sessions.get(payment.sessionId) : undefined;
    const label =
      dimension === 'category'
        ? record.category
        : !payment
          ? '其他收入（非辅导）'
          : projects.get(session?.projectId ?? '')?.organization || '未分类';
    return { record, label };
  });
}

export const incomeDistribution = (
  db: Database,
  from: string,
  to: string,
  dimension: 'category' | 'source',
  ledgerEnabled = true,
) =>
  distribution(
    incomeEntries(db, from, to, dimension, ledgerEnabled),
    row => row.label,
    row => row.record.amountCents,
  );
