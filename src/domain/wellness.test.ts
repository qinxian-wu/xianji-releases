import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { databaseSchema, emptyDatabase, localDay, saveRecord } from './domain';
import { saveWorkout } from './wellness';
import { withArchivedTimer } from './legacyTimerFixture';
import { allModules, defaultModules, moduleSchema } from './modules';
import { confirmDeletion, prepareDeletion } from './deletion';
import { recordOperation, reverseOperation } from './operations';
import { executeTool } from '../assistant/agent';
import { makeReviewReport, reviewSvg } from '../assistant/reviewReport';
import { exerciseLibrary } from './exerciseLibrary';

const at = () => +new Date('2026-10-11T10:00:00+08:00');
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at());
});
afterEach(() => vi.useRealTimers());
it('旧备份与四模块偏好补全新字段，原数据保留', () => {
  const old = saveRecord(emptyDatabase(), 'task', { title: '旧任务' }).db;
  const {
    workouts: _w,
    focusSessions: _s,
    focusCategories: _c,
    focusTemplates: _t,
    ...legacy
  } = old;
  const migrated = databaseSchema.parse(legacy);
  expect(migrated.tasks).toEqual(old.tasks);
  expect(migrated.focusCategories).toContain('背单词');
  expect(migrated.workouts).toEqual([]);
  const { rhythm: _rhythm, diary: _diary, ...legacyModules } = defaultModules;
  expect(
    moduleSchema.parse({ tasks: true, calendar: true, ledger: true, tutoring: false }),
  ).toEqual(legacyModules);
});
it('运动库涵盖常见类别，训练未知指标不虚构', () => {
  expect(exerciseLibrary.length).toBeGreaterThan(150);
  for (const word of ['慢跑', '杠铃卧推', '蛙泳', '太极拳', '拳击', '羽毛球'])
    expect(exerciseLibrary.some(e => e.name === word)).toBe(true);
  const saved = saveWorkout(emptyDatabase(), {
    title: '训练',
    date: localDay(),
    exercises: [{ name: '慢跑', category: '有氧训练' }],
  });
  expect(saved.record.durationMinutes).toBeNull();
  expect(saved.record.exercises[0].distanceKm).toBeNull();
  expect(() =>
    saveWorkout(saved.db, {
      title: '坏记录',
      date: '2026-02-30',
      exercises: [{ name: '跑步', category: '有氧训练' }],
    }),
  ).toThrow();
});
it('历史计时记录可读，旧工具与删除请求不再受理', () => {
  const original = withArchivedTimer(emptyDatabase());
  const db = databaseSchema.parse(JSON.parse(JSON.stringify(original)));
  expect(db.focusSessions).toEqual(original.focusSessions);
  expect(moduleSchema.parse({ ...allModules, focus: true })).toEqual(allModules);
  expect(() => executeTool(db, 'query_exercises', {}, defaultModules)).toThrow('模块已关闭');
  for (const name of ['query_focus_sessions', 'create_focus_template', 'update_focus_category'])
    expect(() => executeTool(db, name, {}, allModules)).toThrow();
  expect(() =>
    prepareDeletion(db, { items: [{ kind: 'focus_session', id: db.focusSessions[0].id }] }),
  ).toThrow();
});
it('删除关联普通任务解除专注链接，撤销能恢复链接', () => {
  let db = saveRecord(emptyDatabase(), 'task', { title: '刷题' }).db;
  db = withArchivedTimer(db, db.tasks[0].id);
  const request = prepareDeletion(db, { items: [{ kind: 'task', id: db.tasks[0].id }] });
  const deleted = recordOperation(db, confirmDeletion(db, request, allModules), '删除任务');
  expect(deleted.db.focusSessions[0].taskId).toBeNull();
  expect(reverseOperation(deleted.db, deleted.operation!.id).focusSessions[0].taskId).toBe(
    db.tasks[0].id,
  );
});
it('有新专注时不可撤销旧专注取消造成重叠', () => {
  const first = withArchivedTimer(emptyDatabase());
  const modified = databaseSchema.parse(first);
  modified.focusSessions[0].status = 'cancelled';
  const cancelled = recordOperation(first, modified, '取消');
  const second = withArchivedTimer(cancelled.db);
  expect(() => reverseOperation(second, cancelled.operation!.id)).toThrow();
});
it('选择性复盘只包含所选模块，图片同范围，全部可用', () => {
  let db = saveWorkout(emptyDatabase(), {
    title: '慢跑',
    date: localDay(),
    durationMinutes: 20,
    exercises: [{ name: '慢跑', category: '有氧训练', minutes: 20 }],
  }).db;
  db = withArchivedTimer(db);
  vi.setSystemTime(at() + 60000);
  const base = {
    ...allModules,
    tasks: false,
    calendar: false,
    ledger: false,
    tutoring: false,
    fitness: false,
  };
  const only = makeReviewReport(db, { ...base, fitness: true });
  expect(only.scope).toEqual(['fitness']);
  expect(only.sources.every(s => s.module === '健身')).toBe(true);
  expect(reviewSvg(only)).not.toContain('日程安排时间分布');
  const all = makeReviewReport(db, allModules);
  expect(all.scope).toHaveLength(5);
  expect(all.sources.some(s => s.module === '专注')).toBe(false);
  expect(all.sections).toHaveLength(5);
  expect(() => reviewSvg(all)).not.toThrow();
});

it('修改训练名称不重置状态、备注和时长', () => {
  let db = saveWorkout(emptyDatabase(), {
    title: '旧名',
    date: localDay(),
    status: 'planned',
    durationMinutes: 45,
    note: '保留',
    exercises: [{ name: '慢跑', category: '有氧训练', minutes: 30 }],
  }).db;
  db = executeTool(db, 'update_workout', { id: db.workouts[0].id, changes: { title: '新名' } }).db;
  expect(db.workouts[0]).toMatchObject({
    title: '新名',
    status: 'planned',
    durationMinutes: 45,
    note: '保留',
  });
});
