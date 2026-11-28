import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { databaseSchema, emptyDatabase, localDay, saveRecord } from './domain';
import {
  changeFocus,
  createFocus,
  focusSeconds,
  focusStatus,
  focusSummary,
  renameFocusCategory,
  saveFocusTemplate,
  saveWorkout,
} from './wellness';
import { allModules, defaultModules, moduleSchema } from './modules';
import { confirmDeletion, prepareDeletion } from './deletion';
import { recordOperation, reverseOperation } from './operations';
import { executeTool, runAgent } from '../assistant/agent';
import { makeReviewReport, reviewSvg } from '../assistant/reviewReport';
import { exerciseLibrary } from './exerciseLibrary';
import { defaultFocusConfig } from '../features/focus/focusNative';

const at = () => +new Date('2026-10-11T10:00:00+08:00');
const input = { title: '背单词', category: '背单词', durationMinutes: 50 };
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
  expect(defaultFocusConfig.autoImmersive).toBe(false);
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
it('未指定时间从消息发出时刻计时，保留秒级时长', () => {
  const saved = createFocus(emptyDatabase(), input, at() - 10000);
  expect(focusSeconds(saved.record, at())).toBe(10);
  expect(+new Date(saved.record.segments[0].start)).toBe(at() - 10000);
  expect(saved.record.targetSeconds).toBe(3000);
});
it('预约不提前计入实际时长，到时自动生效，时间结束独立于进程', () => {
  const saved = createFocus(emptyDatabase(), {
    ...input,
    startAt: new Date(at() + 3600000).toISOString(),
  });
  expect(focusStatus(saved.record)).toBe('scheduled');
  expect(focusSeconds(saved.record)).toBe(0);
  expect(focusStatus(saved.record, at() + 3600000)).toBe('active');
  expect(focusStatus(saved.record, at() + 6600000)).toBe('done');
  expect(focusSeconds(saved.record, at() + 99999999)).toBe(3000);
});
it('暂停和继续不重复统计，提前结束只计实际用时', () => {
  let result = createFocus(emptyDatabase(), input);
  result = changeFocus(result.db, result.record.id, 'pause', at() + 600000);
  expect(focusSeconds(result.record, at() + 3600000)).toBe(600);
  result = changeFocus(result.db, result.record.id, 'resume', at() + 1200000);
  result = changeFocus(result.db, result.record.id, 'finish', at() + 1500000);
  expect(focusSeconds(result.record, at() + 9999999)).toBe(900);
  expect(result.record.status).toBe('done');
  expect(() => changeFocus(result.db, result.record.id, 'finish')).toThrow();
});
it('未开始可取消且实际为零，不能提前标完成', () => {
  let result = createFocus(emptyDatabase(), {
    ...input,
    startAt: new Date(at() + 3600000).toISOString(),
  });
  expect(() => changeFocus(result.db, result.record.id, 'finish')).toThrow();
  result = changeFocus(result.db, result.record.id, 'cancel');
  expect(focusSeconds(result.record, at() + 9999999)).toBe(0);
});
it('一次一项专注，分类必须来自已存在目录', () => {
  const result = createFocus(emptyDatabase(), input);
  expect(() => createFocus(result.db, input)).toThrow('已有');
  expect(() => createFocus(emptyDatabase(), { ...input, category: '随便编造' })).toThrow('已有');
});
it('跨日按实际分配，暂停不跨入第二天', () => {
  vi.setSystemTime(new Date('2026-10-11T23:50:00'));
  let result = createFocus(emptyDatabase(), { ...input, durationMinutes: 50 });
  const begin = Date.now();
  result = changeFocus(result.db, result.record.id, 'pause', begin + 1200000);
  const first = focusSummary(result.db, '2026-10-11', '2026-10-11', begin + 3600000),
    next = focusSummary(result.db, '2026-10-12', '2026-10-12', begin + 3600000);
  expect(first.seconds).toBe(600);
  expect(next.seconds).toBe(600);
  expect(first.completed).toBe(0);
});
it('计时结束不自动完成任务，不合并同名不同任务', () => {
  let db = saveRecord(emptyDatabase(), 'task', { title: '同名任务' }).db;
  db = saveRecord(db, 'task', { title: '同名任务' }).db;
  const first = createFocus(db, { ...input, taskId: db.tasks[0].id });
  let next = changeFocus(first.db, first.record.id, 'finish', at() + 60000);
  const second = createFocus(next.db, { ...input, taskId: db.tasks[1].id });
  next = changeFocus(second.db, second.record.id, 'finish', at() + 120000);
  expect(next.db.tasks.every(t => t.status === 'todo')).toBe(true);
  expect(focusSummary(next.db, localDay(), localDay(), at() + 120000).tasks).toHaveLength(2);
});
it('模板不开始计时；更名合并同步模板和记录', () => {
  let db = saveFocusTemplate(emptyDatabase(), input).db;
  expect(db.focusSessions).toHaveLength(0);
  db = createFocus(db, input).db;
  db = renameFocusCategory(db, '背单词', '复习');
  expect(db.focusCategories).not.toContain('背单词');
  expect(db.focusTemplates[0].category).toBe('复习');
  expect(db.focusSessions[0].category).toBe('复习');
  expect(() =>
    confirmDeletion(
      db,
      prepareDeletion(db, { items: [{ kind: 'focus_category', id: '复习' }] }),
      allModules,
    ),
  ).toThrow();
});
it('删除先生成确认、关闭模块不可确认，撤销只恢复本笔', () => {
  const db = createFocus(emptyDatabase(), input).db;
  const request = prepareDeletion(db, {
    items: [{ kind: 'focus_session', id: db.focusSessions[0].id }],
  });
  expect(db.focusSessions).toHaveLength(1);
  expect(() => confirmDeletion(db, request, defaultModules)).toThrow();
  const removed = recordOperation(db, confirmDeletion(db, request, allModules), '删除专注');
  const later = saveRecord(removed.db, 'task', { title: '后来新增' }).db;
  const restored = reverseOperation(later, removed.operation!.id);
  expect(restored.tasks[0].title).toBe('后来新增');
  expect(restored.focusSessions).toHaveLength(1);
});
it('删除关联普通任务解除专注链接，撤销能恢复链接', () => {
  let db = saveRecord(emptyDatabase(), 'task', { title: '刷题' }).db;
  db = createFocus(db, { ...input, taskId: db.tasks[0].id }).db;
  const request = prepareDeletion(db, { items: [{ kind: 'task', id: db.tasks[0].id }] });
  const deleted = recordOperation(db, confirmDeletion(db, request, allModules), '删除任务');
  expect(deleted.db.focusSessions[0].taskId).toBeNull();
  expect(reverseOperation(deleted.db, deleted.operation!.id).focusSessions[0].taskId).toBe(
    db.tasks[0].id,
  );
});
it('有新专注时不可撤销旧专注取消造成重叠', () => {
  const first = createFocus(emptyDatabase(), input);
  const cancelled = recordOperation(
    first.db,
    changeFocus(first.db, first.record.id, 'cancel').db,
    '取消',
  );
  const second = createFocus(cancelled.db, { ...input, title: '新专注' });
  expect(() => reverseOperation(second.db, cancelled.operation!.id)).toThrow();
});
it('健身和专注工具受模块开关保护，模板可读写', () => {
  for (const tool of ['query_exercises', 'query_focus_categories', 'create_focus_template'])
    expect(() => executeTool(emptyDatabase(), tool, {}, defaultModules)).toThrow('模块已关闭');
  let result = executeTool(emptyDatabase(), 'create_focus_template', input);
  expect(result.receipt?.kind).toBe('focus_template');
  result = executeTool(result.db, 'query_focus_templates', {});
  expect((result.result as { records: unknown[] }).records).toHaveLength(1);
});
it('助手查询后创建并暂停专注，分类和原子回执完整', async () => {
  let step = 0;
  const transport = vi.fn(async () => ({
    choices: [
      {
        finish_reason: step < 3 ? 'tool_calls' : 'stop',
        message:
          step++ === 0
            ? {
                tool_calls: [
                  {
                    id: 'q',
                    type: 'function',
                    function: { name: 'query_focus_categories', arguments: '{}' },
                  },
                ],
              }
            : step === 2
              ? {
                  tool_calls: [
                    {
                      id: 'c',
                      type: 'function',
                      function: { name: 'create_focus_session', arguments: JSON.stringify(input) },
                    },
                  ],
                }
              : step === 3
                ? { content: '已开始专注计时。' }
                : { content: '已开始专注计时。' },
      },
    ],
  }));
  const result = await runAgent({
    db: emptyDatabase(),
    text: '背单词计时50分钟',
    apiKey: 'synthetic',
    provider: 'deepseek',
    model: 'deepseek-flash',
    modules: allModules,
    requestedAt: at() - 5000,
    transport,
  });
  expect(result.db.focusSessions).toHaveLength(1);
  expect(result.receipts[0].kind).toBe('focus_session');
  expect(focusSeconds(result.db.focusSessions[0])).toBe(5);
});
it('选择性复盘只包含所选模块，图片同范围，全部可用', () => {
  let db = saveWorkout(emptyDatabase(), {
    title: '慢跑',
    date: localDay(),
    durationMinutes: 20,
    exercises: [{ name: '慢跑', category: '有氧训练', minutes: 20 }],
  }).db;
  const focus = createFocus(db, input);
  db = changeFocus(focus.db, focus.record.id, 'finish', at() + 60000).db;
  vi.setSystemTime(at() + 60000);
  const base = {
    ...allModules,
    tasks: false,
    calendar: false,
    ledger: false,
    tutoring: false,
    fitness: false,
    focus: false,
  };
  const only = makeReviewReport(db, { ...base, fitness: true });
  expect(only.scope).toEqual(['fitness']);
  expect(only.sources.every(s => s.module === '健身')).toBe(true);
  expect(reviewSvg(only)).not.toContain('日程安排时间分布');
  const study = makeReviewReport(db, { ...base, focus: true });
  expect(study.sections).toHaveLength(2);
  expect(study.sources[0].module).toBe('专注');
  const all = makeReviewReport(db, allModules);
  expect(all.scope).toHaveLength(6);
  expect(all.sections).toHaveLength(7);
  expect(() => reviewSvg(all)).not.toThrow();
});

it('修改训练或模板名称不重置状态、备注和时长', () => {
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
  db = saveFocusTemplate(db, { ...input, note: '保留模板备注' }).db;
  db = executeTool(db, 'update_focus_template', {
    id: db.focusTemplates[0].id,
    changes: { title: '新模板名' },
  }).db;
  expect(db.focusTemplates[0].note).toBe('保留模板备注');
});
