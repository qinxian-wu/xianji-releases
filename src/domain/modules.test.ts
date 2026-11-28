import { beforeEach, expect, it, vi } from 'vitest';
const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: memory.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      memory.set(key, value);
    }),
  },
}));
import {
  allModules,
  defaultModules,
  enabledModules,
  loadModules,
  persistModules,
  requestedDisabledModule,
} from './modules';
import { emptyDatabase, saveRecord } from './domain';
import { executeTool, runAgent } from '../assistant/agent';
import { reminderItems } from '../native/reminders';
import { receivePayment, saveProject, saveSession } from './tutoring';
beforeEach(() => memory.clear());
it('旧安装默认三模块，1至6个模块及全部关闭的选择跨重启保存，不修改记录', async () => {
  const db = saveRecord(emptyDatabase(), 'task', { title: '保留我的记录' }).db;
  memory.set('daylist.database.v1', JSON.stringify(db));
  const before = memory.get('daylist.database.v1');
  expect(await loadModules()).toEqual(defaultModules);
  for (let count = 0; count <= 6; count++) {
    const ids = Object.keys(allModules),
      value = Object.fromEntries(ids.map((id, i) => [id, i < count])) as typeof allModules;
    await persistModules(value);
    expect(enabledModules(await loadModules())).toHaveLength(count);
    expect(memory.get('daylist.database.v1')).toBe(before);
  }
});
it('损坏模块设置停止载入，不覆盖原值', async () => {
  memory.set('daylist.modules.v1', 'broken');
  await expect(loadModules()).rejects.toThrow();
  expect(memory.get('daylist.modules.v1')).toBe('broken');
});
it('明确请求关闭的家教模块时本地拒绝，模型不能改存成普通日程', async () => {
  const transport = vi.fn();
  const db = emptyDatabase();
  const result = await runAgent({
    db,
    text: '给小禾再添加一节明天10点到11点的家教课',
    apiKey: 'test',
    provider: 'deepseek',
    model: 'test',
    modules: defaultModules,
    transport,
  });
  expect(transport).not.toHaveBeenCalled();
  expect(result.db).toEqual(db);
  expect(result.receipts).toEqual([]);
  expect(result.reply).toContain('模块已关闭');
});
it('只开家教时，不把“不要另建普通任务日程”的否定要求误判成开启请求', () => {
  expect(
    requestedDisabledModule('建立家教档案，安排今天的课。不要另建普通任务、日程或收入。', {
      tasks: false,
      calendar: false,
      ledger: false,
      tutoring: true,
      fitness: false,
      focus: false,
    }),
  ).toBeUndefined();
});
it('被关闭的工具即使由模型强行调用也不能查询或写入', () => {
  const db = saveRecord(emptyDatabase(), 'task', { title: '原始任务' }).db;
  for (const [name, args] of [
    ['query_records', { kind: 'task' }],
    ['create_task', { title: '隐藏写入', category: '工作' }],
    ['add_category', { kind: 'task', name: '测试' }],
    ['query_tutoring', {}],
  ] as const) {
    expect(() => executeTool(db, name, args, { ...defaultModules, tasks: false })).toThrow(
      '模块已关闭',
    );
  }
  expect(db.tasks).toHaveLength(1);
  expect(
    executeTool(db, 'query_categories', {}, { ...defaultModules, tasks: false }).result,
  ).not.toHaveProperty('task');
});
it('只向模型发送开启模块的工具定义，违例使整个批次回滚', async () => {
  const db = emptyDatabase();
  const modules = { ...allModules, tasks: false, tutoring: false };
  const transport = vi.fn(async (payload: Record<string, unknown>) => {
    const names = (payload.tools as { function: { name: string } }[]).map(t => t.function.name);
    expect(names).toContain('create_transaction');
    expect(names).not.toContain('create_task');
    expect(names.some(n => n.includes('tutoring'))).toBe(false);
    return {
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                id: '1',
                type: 'function',
                function: {
                  name: 'create_transaction',
                  arguments: JSON.stringify({
                    title: '先暂存',
                    category: '餐饮',
                    kind: 'expense',
                    amountCents: 100,
                    date: '2026-10-10',
                  }),
                },
              },
              {
                id: '2',
                type: 'function',
                function: {
                  name: 'create_task',
                  arguments: JSON.stringify({ title: '不允许', category: '工作' }),
                },
              },
            ],
          },
        },
      ],
    };
  });
  await expect(
    runAgent({
      db,
      text: '测试',
      apiKey: 'test',
      provider: 'deepseek',
      model: 'test',
      modules,
      transport,
    }),
  ).rejects.toThrow('模块已关闭');
  expect(db.transactions).toHaveLength(0);
});
it('关闭模块移除待调度提醒，再开启可恢复，记录未删除', () => {
  const db = saveRecord(emptyDatabase(), 'task', {
    title: '提醒',
    reminderAt: '2027-02-01T10:00',
  }).db;
  expect(reminderItems(db, allModules)).toHaveLength(1);
  expect(reminderItems(db, { ...allModules, tasks: false })).toHaveLength(0);
  expect(reminderItems(db, allModules)).toHaveLength(1);
  expect(db.tasks).toHaveLength(1);
});
it('只开家教也可收款，关联账本保持完整，开启记账后只统计一次', () => {
  let db = saveProject(emptyDatabase(), {
    title: '测试档案',
    student: '测试学生',
    category: '课程辅导',
    billingMode: 'hourly',
    hourlyRateCents: 10000,
  }).db;
  db = saveSession(db, {
    projectId: db.tutoring.projects[0].id,
    title: '测试课程',
    start: '2026-10-10T09:00',
    end: '2026-10-10T10:00',
    status: 'done',
    actualMinutes: 60,
    expectedCents: 10000,
  }).db;
  db = receivePayment(db, {
    sessionId: db.tutoring.sessions[0].id,
    amountCents: 10000,
    date: '2026-10-10',
  }).db;
  expect(db.transactions).toHaveLength(1);
  expect(db.tutoring.payments[0].transactionId).toBe(db.transactions[0].id);
  expect(
    executeTool(db, 'query_ledger_summary', { day: '2026-10-10', period: 'day' }, allModules)
      .result,
  ).toMatchObject({ count: 1, incomeCents: 10000 });
});

it('专注定时任务不被普通任务开关误拦截', () => {
  expect(
    requestedDisabledModule('新建定时任务背单词50分钟', { ...allModules, tasks: false }),
  ).toBeUndefined();
  expect(
    requestedDisabledModule('新建定时任务，同时添加任务买菜', { ...allModules, tasks: false }),
  ).toBe('tasks');
});
