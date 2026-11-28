import { exerciseCatalogInput } from './wellnessSchema';
import { cloneDatabase, databaseSchema, newId, offsetDay } from './domain';
import type { Database } from './domain';
import { focusTemplateInput, focusInput, workoutInput } from './wellnessSchema';
import type { FocusSession } from './wellnessSchema';

export function saveWorkout(db: Database, input: unknown, id?: string) {
  const parsed = workoutInput.parse(input),
    old = id ? db.workouts.find(r => r.id === id) : undefined;
  if (id && !old) throw Error('训练记录不存在，请重新查询');
  const now = new Date().toISOString(),
    record = {
      ...parsed,
      id: old?.id ?? newId(),
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
    };
  return {
    record,
    db: databaseSchema.parse({
      ...db,
      workouts: old ? db.workouts.map(r => (r.id === id ? record : r)) : [...db.workouts, record],
    }),
  };
}
export const focusEnd = (s: FocusSession) => Date.parse(s.segments[s.segments.length - 1].end);
export function focusStatus(s: FocusSession, now = Date.now()) {
  return s.status === 'active'
    ? now < Date.parse(s.segments[0].start)
      ? 'scheduled'
      : now >= focusEnd(s)
        ? 'done'
        : 'active'
    : s.status;
}
/** Validate a write at its commit time; reading a historic backup stays clock-independent. */
export function assertFocusAvailability(db: Database, now = Date.now()) {
  if (
    db.focusSessions.filter(row =>
      ['active', 'scheduled', 'paused'].includes(focusStatus(row, now)),
    ).length > 1
  )
    throw Error('只能有一项进行中、暂停或预约的专注');
}
export function focusSeconds(s: FocusSession, now = Date.now(), from = -Infinity, to = Infinity) {
  return s.segments.reduce(
    (n, v) =>
      n +
      Math.max(0, Math.min(Date.parse(v.end), now, to) - Math.max(Date.parse(v.start), from)) /
        1000,
    0,
  );
}
export const currentFocus = (db: Database, now = Date.now()) =>
  db.focusSessions.find(s => ['active', 'scheduled', 'paused'].includes(focusStatus(s, now)));
export function createFocus(db: Database, input: unknown, requestedAt = Date.now()) {
  const value = focusInput.parse(input);
  if (!db.focusCategories.includes(value.category))
    throw Error('请先查询专注分类并从已有类别中选择；新增分类需用户明确要求');
  if (currentFocus(db)) throw Error('已有进行中、暂停或预约的专注，请先结束或取消这一项');
  if (value.taskId && !db.tasks.some(t => t.id === value.taskId)) throw Error('关联任务不存在');
  const start = value.startAt ? Date.parse(value.startAt) : requestedAt;
  if (value.startAt && start < Date.now() - 60000)
    throw Error('预约开始时间已经过去，请指定未来时间或立即开始');
  const at = new Date().toISOString(),
    record: FocusSession = {
      id: newId(),
      createdAt: at,
      updatedAt: at,
      title: value.title,
      category: value.category,
      note: value.note,
      taskId: value.taskId,
      targetSeconds: value.durationMinutes * 60,
      status: 'active',
      segments: [
        {
          start: new Date(start).toISOString(),
          end: new Date(start + value.durationMinutes * 60000).toISOString(),
        },
      ],
    };
  return {
    record,
    db: databaseSchema.parse({ ...db, focusSessions: [...db.focusSessions, record] }),
  };
}
export function changeFocus(
  db: Database,
  id: string,
  action: 'pause' | 'resume' | 'finish' | 'cancel',
  now = Date.now(),
) {
  const next = cloneDatabase(db),
    record = next.focusSessions.find(s => s.id === id);
  if (!record) throw Error('专注记录不存在');
  const status = focusStatus(record, now);
  if (status === 'done' || status === 'cancelled') throw Error('计时已经结束，不能再次暂停或结束');
  const last = record.segments[record.segments.length - 1];
  if (action === 'resume') {
    if (status !== 'paused') throw Error('只有暂停的计时可以继续');
    if (record.segments.length >= 1000) throw Error('暂停次数过多，请结束后重新开始');
    const remaining = record.targetSeconds - focusSeconds(record, now);
    if (remaining <= 0) throw Error('已达到计划时长');
    record.segments.push({
      start: new Date(now).toISOString(),
      end: new Date(now + remaining * 1000).toISOString(),
    });
    record.status = 'active';
  } else {
    if (action === 'pause' && status !== 'active') throw Error('只有正在进行的计时可以暂停');
    if (status === 'scheduled' && action === 'finish') throw Error('尚未开始，请选择取消预约');
    last.end = new Date(
      Math.max(Date.parse(last.start), Math.min(now, Date.parse(last.end))),
    ).toISOString();
    record.status = action === 'pause' ? 'paused' : action === 'finish' ? 'done' : 'cancelled';
  }
  record.updatedAt = new Date(now).toISOString();
  return { record, db: databaseSchema.parse(next) };
}
export function renameFocusCategory(db: Database, old: string, name: string) {
  name = name.trim();
  if (!name || name.length > 30) throw Error('分类需为1～30字');
  if (!db.focusCategories.includes(old)) throw Error('分类不存在');
  return databaseSchema.parse({
    ...db,
    focusCategories: [...new Set(db.focusCategories.map(c => (c === old ? name : c)))],
    focusTemplates: db.focusTemplates.map(s =>
      s.category === old ? { ...s, category: name, updatedAt: new Date().toISOString() } : s,
    ),
    focusSessions: db.focusSessions.map(s =>
      s.category === old ? { ...s, category: name, updatedAt: new Date().toISOString() } : s,
    ),
  });
}
export function focusSummary(db: Database, start: string, end: string, now = Date.now()) {
  const from = +new Date(start + 'T00:00'),
    to = +new Date(offsetDay(end, 1) + 'T00:00');
  const rows = db.focusSessions
    .map(s => ({ session: s, seconds: focusSeconds(s, now, from, to) }))
    .filter(r => r.seconds > 0);
  const group = (key: (s: FocusSession) => string, label: (s: FocusSession) => string = key) => {
    const map = new Map<string, { id: string; label: string; value: number; count: number }>();
    for (const { session, seconds } of rows) {
      const id = key(session),
        r = map.get(id) ?? { id, label: label(session), value: 0, count: 0 };
      r.value += seconds;
      r.count++;
      map.set(id, r);
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
  };
  return {
    seconds: rows.reduce((n, r) => n + r.seconds, 0),
    completed: rows.filter(
      r =>
        focusStatus(r.session, now) === 'done' &&
        focusEnd(r.session) >= from &&
        focusEnd(r.session) < to,
    ).length,
    categories: group(s => s.category),
    tasks: group(
      s => (s.taskId ? 'task:' + s.taskId : 'title:' + s.title),
      s => (s.taskId ? (db.tasks.find(t => t.id === s.taskId)?.title ?? s.title) : s.title),
    ),
    rows,
  };
}
export const formatFocus = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 3600)).padStart(2, '0')}:${String(Math.floor(whole / 60) % 60).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
};

export function saveFocusTemplate(db: Database, raw: unknown, id?: string) {
  const input = focusTemplateInput.parse(raw);
  if (!db.focusCategories.includes(input.category)) throw Error('请选择已有分类');
  const old = db.focusTemplates.find(t => t.id === id);
  if (id && !old) throw Error('模板不存在');
  const now = new Date().toISOString(),
    record = { ...input, id: old?.id ?? newId(), createdAt: old?.createdAt ?? now, updatedAt: now };
  return {
    record,
    db: databaseSchema.parse({
      ...db,
      focusTemplates: old
        ? db.focusTemplates.map(t => (t.id === id ? record : t))
        : [...db.focusTemplates, record],
    }),
  };
}

export function saveExerciseCatalog(db: Database, input: unknown, id?: string) {
  const value = exerciseCatalogInput.parse(input);
  if (id && !db.exerciseCatalog.some(e => e.id === id)) throw Error('运动项目不存在，请重新查询');
  if (
    db.exerciseCatalog.some(
      e => e.id !== id && e.name.toLocaleLowerCase() === value.name.toLocaleLowerCase(),
    )
  )
    throw Error('我的运动中已有同名项目，请编辑原项目');
  const record = { ...value, id: id ?? newId() };
  return {
    db: databaseSchema.parse({
      ...db,
      exerciseCatalog: id
        ? db.exerciseCatalog.map(e => (e.id === id ? record : e))
        : [...db.exerciseCatalog, record],
    }),
    record,
  };
}
