import { z } from 'zod';
import { cloneDatabase, databaseSchema, newId } from './domain';
import type { Database } from './domain';
import type { Modules } from './modules';

export const deletableKind = z.enum([
  'task',
  'event',
  'transaction',
  'tutoring_project',
  'tutoring_session',
  'tutoring_payment',
  'tutoring_source',
  'exercise',
  'workout',
  'focus_session',
  'focus_category',
  'focus_template',
]);
export const deletionInput = z
  .object({
    items: z
      .array(
        z
          .object({
            kind: deletableKind.exclude(['focus_session', 'focus_category', 'focus_template']),
            id: z.string().min(1),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();
export const deletionRequestSchema = z.object({
  id: z.string().uuid(),
  at: z.string().datetime(),
  status: z.enum(['pending', 'confirmed', 'cancelled', 'expired']),
  items: z
    .array(
      z.object({ kind: deletableKind, id: z.string(), title: z.string(), snapshot: z.string() }),
    )
    .min(1)
    .max(20),
});
export type DeletionRequest = z.infer<typeof deletionRequestSchema>;
export type DeletableKind = z.infer<typeof deletableKind>;
export const deletionLabels: Record<DeletableKind, string> = {
  task: '任务',
  event: '日程',
  transaction: '账目',
  tutoring_project: '辅导档案',
  tutoring_session: '辅导事项',
  tutoring_payment: '辅导收款',
  tutoring_source: '接单来源',
  exercise: '运动目录',
  workout: '训练记录',
  focus_session: '专注记录',
  focus_category: '专注分类',
  focus_template: '专注模板',
};
function rows(db: Database, kind: DeletableKind) {
  return kind === 'exercise'
    ? db.exerciseCatalog
    : kind === 'focus_template'
      ? db.focusTemplates
      : kind === 'workout'
        ? db.workouts
        : kind === 'focus_session'
          ? db.focusSessions
          : kind === 'focus_category'
            ? db.focusCategories.map(name => ({ id: name, title: name }))
            : kind === 'task'
              ? db.tasks
              : kind === 'event'
                ? db.events
                : kind === 'transaction'
                  ? db.transactions
                  : kind === 'tutoring_project'
                    ? db.tutoring.projects
                    : kind === 'tutoring_session'
                      ? db.tutoring.sessions
                      : kind === 'tutoring_source'
                        ? db.tutoring.sources.map(name => ({ id: name, title: name }))
                        : db.tutoring.payments;
}
function assertAllowed(db: Database, kind: DeletableKind, id: string) {
  if (
    kind === 'focus_category' &&
    (db.focusCategories.length <= 1 ||
      [...db.focusSessions, ...db.focusTemplates].some(s => s.category === id))
  )
    throw Error('分类仍被记录使用或是最后一个分类，请先更名合并，不能删除');
  if (kind === 'transaction' && db.tutoring.payments.some(p => p.transactionId === id))
    throw Error('这笔账目关联辅导收款，请先确认撤销对应收款，不能单独删除账目');
  if (kind === 'tutoring_project' && db.tutoring.sessions.some(s => s.projectId === id))
    throw Error('档案下还有辅导事项，请先逐项处理，不能连同课时和收款直接删除');
  if (kind === 'tutoring_session' && db.tutoring.payments.some(p => p.sessionId === id))
    throw Error('这项辅导已有收款，请先确认撤销对应收款，不能直接删除');
  if (kind === 'tutoring_source' && db.tutoring.projects.some(p => p.organization === id))
    throw Error('来源仍有关联档案，请改名合并或先修改档案来源，不会连同档案一起删除');
}
export function prepareDeletion(db: Database, raw: unknown): DeletionRequest {
  const input = deletionInput.parse(raw);
  const ids = new Set<string>();
  const items = input.items.map(({ kind, id }) => {
    if (ids.has(`${kind}:${id}`)) throw Error('待删除记录重复');
    ids.add(`${kind}:${id}`);
    const record = rows(db, kind).find(row => row.id === id);
    if (!record) throw Error('记录不存在，请重新查询');
    assertAllowed(db, kind, id);
    return {
      kind,
      id,
      title:
        'title' in record
          ? record.title
          : 'name' in record
            ? record.name
            : `辅导收款 ¥${(record.amountCents / 100).toFixed(2)}`,
      snapshot: JSON.stringify(record),
    };
  });
  return { id: newId(), at: new Date().toISOString(), status: 'pending', items };
}
export function confirmDeletion(db: Database, request: DeletionRequest, modules: Modules) {
  deletionRequestSchema.parse(request);
  if (request.status !== 'pending' || Date.now() - Date.parse(request.at) > 86400000)
    throw Error('这次删除确认已失效，请重新查询并发起删除');
  for (const item of request.items) {
    const enabled =
      item.kind === 'workout' || item.kind === 'exercise'
        ? modules.fitness
        : item.kind === 'focus_session' ||
            item.kind === 'focus_category' ||
            item.kind === 'focus_template'
          ? false
          : item.kind === 'task'
            ? modules.tasks
            : item.kind === 'event'
              ? modules.calendar
              : item.kind === 'transaction'
                ? modules.ledger
                : modules.tutoring;
    if (item.kind.startsWith('focus_')) throw Error('该历史操作已停用，原记录保留');
    if (!enabled) throw Error('相关模块已关闭，请重新开启后再发起删除');
    const record = rows(db, item.kind).find(row => row.id === item.id);
    if (!record || JSON.stringify(record) !== item.snapshot)
      throw Error('待删除记录已经变化，本次未删除，请重新查询确认');
    assertAllowed(db, item.kind, item.id);
  }
  const next = cloneDatabase(db);
  for (const { kind, id } of request.items) {
    if (kind === 'focus_template')
      next.focusTemplates = next.focusTemplates.filter(r => r.id !== id);
    if (kind === 'exercise') next.exerciseCatalog = next.exerciseCatalog.filter(r => r.id !== id);
    if (kind === 'workout') next.workouts = next.workouts.filter(r => r.id !== id);
    if (kind === 'focus_session') next.focusSessions = next.focusSessions.filter(r => r.id !== id);
    if (kind === 'focus_category')
      next.focusCategories = next.focusCategories.filter(r => r !== id);
    if (kind === 'task') {
      next.focusSessions = next.focusSessions.map(r =>
        r.taskId === id ? { ...r, taskId: null } : r,
      );
      next.tasks = next.tasks.filter(r => r.id !== id);
      next.events = next.events.map(r => (r.taskId === id ? { ...r, taskId: null } : r));
    }
    if (kind === 'event') next.events = next.events.filter(r => r.id !== id);
    if (kind === 'transaction') next.transactions = next.transactions.filter(r => r.id !== id);
    if (kind === 'tutoring_project')
      next.tutoring.projects = next.tutoring.projects.filter(r => r.id !== id);
    if (kind === 'tutoring_session')
      next.tutoring.sessions = next.tutoring.sessions.filter(r => r.id !== id);
    if (kind === 'tutoring_source')
      next.tutoring.sources = next.tutoring.sources.filter(name => name !== id);
    if (kind === 'tutoring_payment') {
      const payment = next.tutoring.payments.find(r => r.id === id)!;
      next.tutoring.payments = next.tutoring.payments.filter(r => r.id !== id);
      next.transactions = next.transactions.filter(r => r.id !== payment.transactionId);
    }
  }
  return databaseSchema.parse(next);
}
