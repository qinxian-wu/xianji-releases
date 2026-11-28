import { afterEach, expect, it, vi } from 'vitest';
import { addCategory } from '../domain/categories';
import { databaseSchema, emptyDatabase, recordInput, saveRecord } from '../domain/domain';
import { createRepeatingEvents } from '../domain/repeatingEvents';
import { reminderItems } from '../native/reminders';
import { executeTool, runAgent } from './agent';
import { mergeChatEntries, makeChatEntry } from './chatHistory';
import type { Transport } from './agent';
import { completeSession, saveProject, saveSession } from '../domain/tutoring';
import { editedTaskRepeat } from '../domain/recurrence';

it('编辑二月末的月度任务备注不改变 31 日锚点，三月仍回到月底', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-02-28T12:00:00'));
  const first = saveRecord(emptyDatabase(), 'task', {
    title: '月底对账',
    due: '2027-02-28',
    repeat: { frequency: 'monthly', anchorDay: 31, until: '2027-04-30' },
  });
  const old = first.db.tasks[0];
  const repeat = editedTaskRepeat('monthly', old.due!, '2027-04-30', old);
  const edited = saveRecord(
    first.db,
    'task',
    { ...recordInput(old), note: '只改备注', repeat },
    old.id,
  );
  const completed = saveRecord(
    edited.db,
    'task',
    { ...recordInput(edited.record), status: 'done' },
    old.id,
  ).db;
  expect(completed.tasks[1].due).toBe('2027-03-31');
  expect(completed.tasks[1].repeat?.anchorDay).toBe(31);
});
it('明确改截止日或重复周期时采用新锚点，关闭重复仍可清空日期', () => {
  const old = { due: '2028-02-29', repeat: { frequency: 'monthly' as const, anchorDay: 31 } };
  expect(editedTaskRepeat('monthly', '2028-02-29', '', old)?.anchorDay).toBe(31);
  expect(editedTaskRepeat('monthly', '2028-02-20', '', old)?.anchorDay).toBe(20);
  expect(editedTaskRepeat('weekly', '2028-02-29', '', old)?.anchorDay).toBe(29);
  expect(editedTaskRepeat('none', '', '', old)).toBeNull();
  expect(() => editedTaskRepeat('monthly', '', '', old)).toThrow('截止日期');
});

it('助手历史可以持久化辅导操作回执', () => {
  const entry = makeChatEntry(
    'assistant',
    '测试辅导回执',
    { provider: 'deepseek', model: 'deepseek-flash' },
    'test-session',
    {
      receipts: [
        { kind: 'tutoring_payment', title: '测试到账', category: '辅导收入', operation: 'create' },
      ],
    },
  );
  expect(mergeChatEntries([], JSON.parse(JSON.stringify([entry])))).toEqual([entry]);
});
it('旧辅导事项补默认提醒，已完成事项不再安排提醒', () => {
  const project = saveProject(emptyDatabase(), {
    title: '测试档案',
    student: '测试学生',
    category: '课程辅导',
    billingMode: 'hourly',
    hourlyRateCents: 10000,
  });
  const lesson = saveSession(project.db, {
    projectId: project.record.id,
    title: '测试课程',
    start: '2026-10-20T09:00',
    end: '2026-10-20T10:00',
    reminderAt: '2026-10-20T08:50',
  });
  expect(reminderItems(lesson.db)).toEqual([
    { id: lesson.record.id, title: '测试课程', at: '2026-10-20T08:50', kind: 'tutoring' },
  ]);
  const legacy = JSON.parse(JSON.stringify(lesson.db));
  delete legacy.tutoring.sessions[0].reminderAt;
  expect(databaseSchema.parse(legacy).tutoring.sessions[0].reminderAt).toBeNull();
  expect(
    reminderItems(completeSession(lesson.db, lesson.record.id, { actualMinutes: 60 }).db),
  ).toEqual([]);
});

afterEach(() => vi.useRealTimers());
it('旧数据补全新字段，不改金额、编号和原分类', () => {
  const original = saveRecord(emptyDatabase(), 'task', { title: '旧任务', due: '2026-10-20' }).db;
  const legacy = JSON.parse(JSON.stringify(original));
  delete legacy.categoryCatalog;
  for (const key of ['reminderAt', 'repeat', 'repeatFrom']) delete legacy.tasks[0][key];
  const restored = databaseSchema.parse(legacy);
  expect(restored.tasks[0]).toEqual(original.tasks[0]);
  expect(restored.categoryCatalog).toEqual({
    task: ['未分类'],
    event: [],
    expense: [],
    income: [],
  });
});
it('分类可先建立，删除最后一条记录后仍存在', () => {
  let db = addCategory(emptyDatabase(), 'expense', '宠物');
  expect(executeTool(db, 'query_categories', {}).result).toMatchObject({
    expense: expect.arrayContaining(['宠物']),
  });
  db = saveRecord(db, 'transaction', {
    title: '粮食',
    category: '宠物',
    amountCents: 1234,
    kind: 'expense',
    date: '2026-10-10',
  }).db;
  db.transactions = [];
  expect(db.categoryCatalog.expense).toEqual(['宠物']);
});
it('月末重复任务完成后生成下次，不累计月末偏移，不重复生成', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-31T12:00:00'));
  const first = saveRecord(emptyDatabase(), 'task', {
    title: '月末对账',
    category: '财务',
    due: '2027-01-31',
    reminderAt: '2027-01-31T09:00',
    repeat: { frequency: 'monthly', anchorDay: 31, until: null },
  });
  let db = saveRecord(
    first.db,
    'task',
    { ...recordInput(first.record), status: 'done' },
    first.record.id,
  ).db;
  expect(db.tasks[1]).toMatchObject({
    due: '2027-02-28',
    reminderAt: '2027-02-28T09:00',
    repeatFrom: first.record.id,
  });
  const next = db.tasks[1];
  vi.setSystemTime(new Date('2027-02-28T12:00:00'));
  db = saveRecord(db, 'task', { ...recordInput(next), status: 'done' }, next.id).db;
  expect(db.tasks[2].due).toBe('2027-03-31');
  db = saveRecord(db, 'task', { ...recordInput(db.tasks[0]), status: 'todo' }, first.record.id).db;
  db = saveRecord(db, 'task', { ...recordInput(db.tasks[0]), status: 'done' }, first.record.id).db;
  expect(db.tasks).toHaveLength(3);
});
it('重复截止后不再生成，提醒只同步未完成任务和日程', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-10T12:00:00'));
  const first = saveRecord(emptyDatabase(), 'task', {
    title: '今日结束',
    due: '2027-01-10',
    reminderAt: '2027-01-10T14:00',
    repeat: { frequency: 'daily', anchorDay: 10, until: '2027-01-10' },
  });
  const db = saveRecord(
    first.db,
    'task',
    { ...recordInput(first.record), status: 'done' },
    first.record.id,
  ).db;
  expect(db.tasks).toHaveLength(1);
  expect(reminderItems(db)).toEqual([]);
});
it('重复日程按原月中日计算，跨午夜与提醒偏移保持，原库不变', () => {
  const db = emptyDatabase();
  const next = createRepeatingEvents(
    db,
    {
      title: '月末复盘',
      category: '工作',
      start: '2027-01-31T23:00',
      end: '2027-02-01T01:00',
      reminderAt: '2027-01-31T22:45',
    },
    { frequency: 'monthly', count: 3 },
  );
  expect(db.events).toHaveLength(0);
  expect(next.events.map(e => e.start)).toEqual([
    '2027-01-31T23:00',
    '2027-02-28T23:00',
    '2027-03-31T23:00',
  ]);
  expect(next.events[1].end).toBe('2027-03-01T01:00');
  expect(next.events[1].reminderAt).toBe('2027-02-28T22:45');
  expect(new Set(next.events.map(e => e.id)).size).toBe(3);
  expect(new Set(next.events.map(e => e.seriesId)).size).toBe(1);
});
it('AI 可设置提醒和重复，部分修改不清空未提及字段', () => {
  const created = executeTool(emptyDatabase(), 'create_task', {
    title: '读书',
    category: '学习',
    due: '2027-02-01',
    reminderAt: '2027-02-01T20:00',
    repeat: { frequency: 'weekly', anchorDay: 1, until: null },
  });
  const edited = executeTool(created.db, 'update_task', {
    id: created.db.tasks[0].id,
    changes: { title: '读两页' },
  }).db.tasks[0];
  expect(edited).toMatchObject({ reminderAt: '2027-02-01T20:00', repeat: { frequency: 'weekly' } });
  const event = executeTool(emptyDatabase(), 'create_event', {
    title: '读书',
    category: '学习',
    start: '2027-02-01T20:00',
    end: '2027-02-01T21:00',
    reminderAt: '2027-02-01T19:50',
  });
  expect(
    executeTool(event.db, 'update_event', { id: event.db.events[0].id, changes: { title: '阅读' } })
      .db.events[0].reminderAt,
  ).toBe('2027-02-01T19:50');
});
it('AI 周统计包含跨年收入，未实际入账的不计入', () => {
  let db = saveRecord(emptyDatabase(), 'transaction', {
    title: '收入',
    category: '工资',
    kind: 'income',
    amountCents: 10001,
    date: '2026-12-31',
  }).db;
  db = saveRecord(db, 'task', { title: '待到账收入 200 元', due: '2027-01-01' }).db;
  expect(
    executeTool(db, 'query_ledger_summary', { day: '2027-01-01', period: 'week' }).result,
  ).toMatchObject({
    start: '2026-12-28',
    end: '2027-01-03',
    count: 1,
    incomeCents: 10001,
    balanceCents: 10001,
  });
});
it('工具失败与不同编号重复新增都中止整批写入', async () => {
  const options = {
    db: emptyDatabase(),
    text: '记账',
    apiKey: 'test',
    provider: 'deepseek' as const,
    model: 'test',
  };
  const first = {
    name: 'create_task',
    arguments: JSON.stringify({ title: '不应部分保存', category: '工作' }),
  };
  for (const second of [
    first,
    {
      name: 'create_transaction',
      arguments: JSON.stringify({ title: '缺少金额', category: '餐饮' }),
    },
  ]) {
    const transport = vi.fn<Transport>().mockResolvedValue({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              { id: 'one', type: 'function', function: first },
              { id: 'two', type: 'function', function: second },
            ],
          },
        },
      ],
    });
    await expect(runAgent({ ...options, transport })).rejects.toThrow('本轮全部改动未保存');
    expect(options.db.tasks).toHaveLength(0);
  }
});
it('历史按 ID 去重、保留费用与型号，保留完整会话并去掉未知敏感字段', () => {
  const entry = makeChatEntry(
    'assistant',
    '已完成',
    { provider: 'deepseek', model: 'deepseek-flash' },
    'session',
    {
      charges: [
        {
          usage: { input: 100, output: 10, cached: 0 },
          min: 0.001,
          max: 0.001,
          currency: 'CNY',
          note: '估算',
        },
      ],
    },
  );
  const incoming = Array.from({ length: 110 }, (_, i) => ({ ...entry, id: String(i) }));
  const result = mergeChatEntries([entry], incoming);
  expect(result).toHaveLength(111);
  expect(
    mergeChatEntries([entry], [{ ...entry, apiKey: 'test-secret' } as typeof entry]),
  ).toHaveLength(1);
  expect(
    JSON.stringify(mergeChatEntries([], [{ ...entry, apiKey: 'test-secret' } as typeof entry])),
  ).not.toContain('test-secret');
  expect(result[0].charges?.[0].min).toBe(0.001);
});
