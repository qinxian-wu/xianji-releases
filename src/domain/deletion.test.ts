import { expect, it, vi } from 'vitest';
import { executeTool, runAgent } from '../assistant/agent';
import type { Transport } from '../assistant/agent';
import { confirmDeletion, prepareDeletion } from './deletion';
import { emptyDatabase, recordInput, saveRecord } from './domain';
import { allModules } from './modules';
import { saveProject, saveSession, receivePayment } from './tutoring';

it('各模块批量删除保留无关记录，最多20条并拒绝重复或空清单', () => {
  const t = saveRecord(emptyDatabase(), 'task', { title: '任务' });
  const e = saveRecord(t.db, 'event', {
    title: '日程',
    start: '2026-10-10T10:00',
    end: '2026-10-10T11:00',
  });
  const m = saveRecord(e.db, 'transaction', {
    title: '午餐',
    kind: 'expense',
    amountCents: 1000,
    date: '2026-10-10',
    category: '餐饮',
  });
  const p = saveProject(m.db, {
    title: '空档案',
    student: '合成学生',
    billingMode: 'manual',
    category: '课程辅导',
    organization: '自接单',
  });
  const p2 = saveProject(p.db, {
    title: '保留档案',
    student: '合成学生二',
    billingMode: 'manual',
    category: '课程辅导',
    organization: '自接单',
  });
  const s = saveSession(p2.db, {
    projectId: p2.record.id,
    title: '未收款事项',
    kind: 'milestone',
    due: '2026-10-10',
  });
  const items = [
    { kind: 'task', id: t.record.id },
    { kind: 'event', id: e.record.id },
    { kind: 'transaction', id: m.record.id },
    { kind: 'tutoring_project', id: p.record.id },
    { kind: 'tutoring_session', id: s.record.id },
  ];
  const request = prepareDeletion(s.db, { items });
  const next = confirmDeletion(s.db, request, allModules);
  expect(next.tasks).toHaveLength(0);
  expect(next.events).toHaveLength(0);
  expect(next.transactions).toHaveLength(0);
  expect(next.tutoring.sessions).toHaveLength(0);
  expect(next.tutoring.projects.map(v => v.id)).toEqual([p2.record.id]);
  expect(() => prepareDeletion(s.db, { items: [] })).toThrow();
  expect(() => prepareDeletion(s.db, { items: [items[0], items[0]] })).toThrow('重复');
  expect(() => prepareDeletion(s.db, { items: Array(21).fill(items[0]) })).toThrow();
  expect(s.db.tasks).toHaveLength(1);
});
it('已到账课时/档案/关联账目不能拆删，撤销收款确认后同步账本', () => {
  const p = saveProject(emptyDatabase(), {
    title: '测试课程',
    student: '合成学生',
    billingMode: 'manual',
    category: '课程辅导',
    organization: '自接单',
  });
  const s = saveSession(p.db, {
    projectId: p.record.id,
    title: '已完成',
    kind: 'milestone',
    due: '2026-10-10',
    status: 'done',
    expectedCents: 10000,
  });
  const paid = receivePayment(s.db, {
    sessionId: s.record.id,
    amountCents: 10000,
    date: '2026-10-10',
  });
  for (const item of [
    { kind: 'tutoring_project', id: p.record.id },
    { kind: 'tutoring_session', id: s.record.id },
    { kind: 'transaction', id: paid.record.transactionId },
  ])
    expect(() => prepareDeletion(paid.db, { items: [item] })).toThrow();
  const request = prepareDeletion(paid.db, {
    items: [{ kind: 'tutoring_payment', id: paid.record.id }],
  });
  const next = confirmDeletion(paid.db, request, { ...allModules, ledger: false });
  expect(next.tutoring.payments).toHaveLength(0);
  expect(next.transactions).toHaveLength(0);
  expect(next.tutoring.sessions).toHaveLength(1);
  expect(paid.db.transactions).toHaveLength(1);
});
it('批量清单有任一记录改变时整批不删，已确认/不存在的记录不可重复执行', () => {
  const a = saveRecord(emptyDatabase(), 'task', { title: '甲' });
  const b = saveRecord(a.db, 'task', { title: '乙' });
  const request = prepareDeletion(b.db, {
    items: b.db.tasks.map(t => ({ kind: 'task', id: t.id })),
  });
  const changed = saveRecord(
    b.db,
    'task',
    { ...recordInput(b.record), note: '变化' },
    b.record.id,
  ).db;
  expect(() => confirmDeletion(changed, request, allModules)).toThrow('已经变化');
  expect(changed.tasks).toHaveLength(2);
  expect(() => confirmDeletion(b.db, { ...request, status: 'confirmed' }, allModules)).toThrow(
    '失效',
  );
  const deleted = confirmDeletion(b.db, request, allModules);
  expect(() => confirmDeletion(deleted, request, allModules)).toThrow('已经变化');
});

it('模型只能生成待确认清单，确认才删除，取消/超期/关闭模块/内容变更均拒绝', () => {
  const first = saveRecord(emptyDatabase(), 'task', { title: '待删任务', note: '必须保留到确认' });
  const raw = { items: [{ kind: 'task', id: first.record.id }] };
  const proposed = executeTool(first.db, 'request_delete_records', raw);
  expect(proposed.db.tasks).toHaveLength(1);
  expect(proposed.deletionRequest?.status).toBe('pending');
  const request = proposed.deletionRequest!;
  expect(confirmDeletion(first.db, request, allModules).tasks).toHaveLength(0);
  expect(first.db.tasks).toHaveLength(1);
  expect(() => confirmDeletion(first.db, { ...request, status: 'cancelled' }, allModules)).toThrow(
    '失效',
  );
  expect(() =>
    confirmDeletion(first.db, { ...request, at: '2020-01-01T00:00:00.000Z' }, allModules),
  ).toThrow('失效');
  expect(() => confirmDeletion(first.db, request, { ...allModules, tasks: false })).toThrow('关闭');
  const edited = saveRecord(
    first.db,
    'task',
    { ...recordInput(first.record), note: '后来改了' },
    first.record.id,
  ).db;
  expect(() => confirmDeletion(edited, request, allModules)).toThrow('已经变化');
});
it('删除任务保留关联日程并解除关联，其他记录不变', () => {
  const task = saveRecord(emptyDatabase(), 'task', { title: '周报' });
  const event = saveRecord(task.db, 'event', {
    title: '写周报',
    taskId: task.record.id,
    start: '2026-10-10T10:00',
    end: '2026-10-10T11:00',
  });
  const request = prepareDeletion(event.db, { items: [{ kind: 'task', id: task.record.id }] });
  const deleted = confirmDeletion(event.db, request, allModules);
  expect(deleted.events).toHaveLength(1);
  expect(deleted.events[0].taskId).toBeNull();
  expect(deleted.tasks).toHaveLength(0);
});
it('删除请求必须先查本轮记录，模型不能直接调用确认删除，标记完成仍可直接用更新', async () => {
  const created = saveRecord(emptyDatabase(), 'task', { title: '周报' });
  const done = executeTool(created.db, 'update_task', {
    id: created.record.id,
    changes: { status: 'done' },
  });
  expect(done.db.tasks[0].status).toBe('done');
  expect(() =>
    executeTool(created.db, 'confirm_delete_records', {
      items: [{ kind: 'task', id: created.record.id }],
    }),
  ).toThrow('不支持');
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                id: 'guess',
                type: 'function',
                function: {
                  name: 'request_delete_records',
                  arguments: JSON.stringify({ items: [{ kind: 'task', id: created.record.id }] }),
                },
              },
            ],
          },
        },
      ],
    })
    .mockResolvedValueOnce({
      choices: [{ finish_reason: 'stop', message: { content: '需要先查询' } }],
    });
  await expect(
    runAgent({
      db: created.db,
      text: '删除周报',
      apiKey: 'synthetic',
      provider: 'deepseek',
      model: 'test',
      transport,
    }),
  ).rejects.toThrow('删除前必须');
  expect(created.db.tasks).toHaveLength(1);
});
