import { ledgerRange } from './ledger';
import { databaseSchema, newId, saveRecord } from './domain';
import type { Database } from './domain';
import { paymentInput, projectInput, sessionInput } from './tutoringSchema';
import type { Tutoring, TutoringProject, TutoringSession } from './tutoringSchema';

export const projectBillingLabels = { hourly: '按小时', manual: '每次确认费用' };
export function saveProject(db: Database, raw: unknown, id?: string) {
  const input = projectInput.parse(raw);
  const old = id ? db.tutoring.projects.find(p => p.id === id) : undefined;
  if (id && !old) throw Error('档案不存在，请重新查询');
  const now = new Date().toISOString();
  const record = {
    ...input,
    id: old?.id ?? newId(),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
  };
  return {
    db: databaseSchema.parse({
      ...db,
      tutoring: {
        ...db.tutoring,
        sources: [
          ...new Set([
            ...db.tutoring.sources,
            ...(record.organization ? [record.organization] : []),
          ]),
        ],
        projects: old
          ? db.tutoring.projects.map(p => (p.id === id ? record : p))
          : [...db.tutoring.projects, record],
      },
    }),
    record,
  };
}
export function hourlyFee(rateCents: number, minutes: number) {
  return Math.round((rateCents * minutes) / 60);
}
export function completeSession(
  db: Database,
  id: string,
  changes: { actualMinutes?: number; expectedCents?: number; note?: string },
) {
  const old = db.tutoring.sessions.find(s => s.id === id);
  if (!old) throw Error('辅导事项不存在');
  const actualMinutes = changes.actualMinutes ?? old.actualMinutes;
  let expectedCents = changes.expectedCents ?? old.expectedCents;
  if (
    expectedCents === null &&
    old.kind === 'lesson' &&
    actualMinutes !== null &&
    old.hourlyRateCents !== null
  )
    expectedCents = hourlyFee(old.hourlyRateCents, actualMinutes);
  if (expectedCents === null) throw Error('请先确认这个事项预计能收多少钱');
  return saveSession(
    db,
    { ...sessionInputOf(old), ...changes, status: 'done', actualMinutes, expectedCents },
    id,
  );
}
export function plannedMinutes(start: string, end: string) {
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
}
export function saveSession(db: Database, raw: unknown, id?: string) {
  const input = sessionInput.parse(raw);
  const old = id ? db.tutoring.sessions.find(s => s.id === id) : undefined;
  if (id && !old) throw Error('辅导记录不存在，请重新查询');
  const project = db.tutoring.projects.find(p => p.id === input.projectId);
  if (!project) throw Error('请先创建辅导档案');
  if (!old && project.status === 'archived') throw Error('请先恢复已归档的档案');
  if (old && input.projectId !== old.projectId) throw Error('已有辅导记录不能移到其他档案');
  if (
    !old &&
    project.billingMode === 'hourly' &&
    typeof raw === 'object' &&
    raw !== null &&
    !Object.prototype.hasOwnProperty.call(raw, 'hourlyRateCents')
  )
    input.hourlyRateCents = project.hourlyRateCents;
  const now = new Date().toISOString();
  const record = {
    ...input,
    id: old?.id ?? newId(),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
  };
  return {
    db: databaseSchema.parse({
      ...db,
      tutoring: {
        ...db.tutoring,
        sessions: old
          ? db.tutoring.sessions.map(s => (s.id === id ? record : s))
          : [...db.tutoring.sessions, record],
      },
    }),
    record,
  };
}
export function receivePayment(db: Database, raw: unknown) {
  const input = paymentInput.parse(raw);
  const session = db.tutoring.sessions.find(s => s.id === input.sessionId);
  if (!session || session.status !== 'done') throw Error('请先把辅导标记为已完成并确认预计费用');
  const project = db.tutoring.projects.find(p => p.id === session.projectId)!;
  const paid = db.tutoring.payments
    .filter(p => p.sessionId === session.id)
    .reduce((n, p) => n + p.amountCents, 0);
  if (paid + input.amountCents > session.expectedCents!)
    throw Error('收款超过待收金额，请先核实预计费用');
  const saved = saveRecord(db, 'transaction', {
    title: `${project.student} · ${session.title}`,
    kind: 'income',
    category: '辅导收入',
    amountCents: input.amountCents,
    date: input.date,
    note: input.note,
  });
  const now = new Date().toISOString();
  const record = {
    ...input,
    id: newId(),
    transactionId: saved.record.id,
    createdAt: now,
    updatedAt: now,
  };
  return {
    db: databaseSchema.parse({
      ...saved.db,
      tutoring: { ...db.tutoring, payments: [...db.tutoring.payments, record] },
    }),
    record,
  };
}
export function voidPayment(db: Database, id: string) {
  const payment = db.tutoring.payments.find(p => p.id === id);
  if (!payment) throw Error('收款记录不存在');
  return databaseSchema.parse({
    ...db,
    transactions: db.transactions.filter(t => t.id !== payment.transactionId),
    tutoring: { ...db.tutoring, payments: db.tutoring.payments.filter(p => p.id !== id) },
  });
}
export function updatePayment(
  db: Database,
  id: string,
  changes: { amountCents?: number; date?: string; note?: string },
) {
  const old = db.tutoring.payments.find(p => p.id === id);
  if (!old) throw Error('收款记录不存在');
  const input = paymentInput.parse({
    sessionId: old.sessionId,
    amountCents: old.amountCents,
    date: old.date,
    note: old.note,
    ...changes,
  });
  return replacePayment(db, old.id, input);
}
function replacePayment(
  db: Database,
  id: string,
  input: { sessionId: string; amountCents: number; date: string; note: string },
) {
  const old = db.tutoring.payments.find(p => p.id === id)!;
  const updatedAt = new Date().toISOString();
  const record = { ...old, ...input, updatedAt };
  return {
    db: databaseSchema.parse({
      ...db,
      transactions: db.transactions.map(t =>
        t.id === old.transactionId
          ? { ...t, amountCents: input.amountCents, date: input.date, note: input.note, updatedAt }
          : t,
      ),
      tutoring: {
        ...db.tutoring,
        payments: db.tutoring.payments.map(p => (p.id === id ? record : p)),
      },
    }),
    record,
  };
}
export type IncomePeriod = 'day' | 'week' | 'month' | 'year';
export function periodRange(anchor: string, period: IncomePeriod) {
  const { start, end } = ledgerRange(anchor, period);
  return { from: start, to: end };
}
export function tutoringTotals(data: Tutoring, projectId?: string) {
  const sessions = data.sessions.filter(
    s => (!projectId || s.projectId === projectId) && s.status === 'done',
  );
  const ids = new Set(sessions.map(s => s.id));
  const expectedCents = sessions.reduce((n, s) => n + (s.expectedCents ?? 0), 0);
  const paidCents = data.payments
    .filter(p => ids.has(p.sessionId))
    .reduce((n, p) => n + p.amountCents, 0);
  return {
    minutes: sessions.reduce((n, s) => n + (s.actualMinutes ?? 0), 0),
    expectedCents,
    paidCents,
    outstandingCents: expectedCents - paidCents,
  };
}
export function sessionConflicts(
  db: Database,
  input: Pick<TutoringSession, 'start' | 'end' | 'status'>,
  id?: string,
) {
  const { start, end } = input;
  if (input.status === 'cancelled' || !start || !end) return [];
  return [...db.events, ...db.tutoring.sessions.filter(s => s.status !== 'cancelled')]
    .filter(s => s.id !== id && s.start && s.end && s.start < end && s.end > start)
    .map(s => s.title);
}
export function projectInputOf(project: TutoringProject) {
  const { id: _id, createdAt: _c, updatedAt: _u, ...input } = project;
  return input;
}
export function sessionInputOf(session: TutoringSession) {
  const { id: _id, createdAt: _c, updatedAt: _u, ...input } = session;
  return input;
}
