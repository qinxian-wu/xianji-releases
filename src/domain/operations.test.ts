import { describe, expect, it, vi } from 'vitest';
import { databaseSchema, emptyDatabase, recordInput, saveRecord } from './domain';
import { mergeStagedDatabase, recordOperation, reverseOperation } from './operations';
import { confirmDeletion, prepareDeletion } from './deletion';
import { allModules } from './modules';
import { saveProject, saveSession, receivePayment } from './tutoring';
import { runAgent } from '../assistant/agent';
import type { Transport } from '../assistant/agent';
import { conversationHistory, makeChatEntry } from '../assistant/chatHistory';
import { addCategory } from './categories';
import { confirmDeletionWithHistory } from './deletionHistory';

function add(db = emptyDatabase(), title = '七点半任务') {
  const saved = saveRecord(db, 'task', { title, category: '工作' });
  return { ...recordOperation(db, saved.db, `新增${title}`), id: saved.record.id };
}
const business = (db: ReturnType<typeof emptyDatabase>) => {
  const { operationHistory: _history, ...rest } = db;
  return rest;
};
describe('逐项撤销，保留之后的无关改动', () => {
  it('用户场景：撤销7点半新增，7点35新增仍在，跨重启/JSON备份保留操作记录', () => {
    const first = add();
    const later = add(first.db, '七点三十五保留任务');
    const restarted = databaseSchema.parse(JSON.parse(JSON.stringify(later.db)));
    const reverted = reverseOperation(restarted, first.operation!.id);
    expect(reverted.tasks.map(t => t.title)).toEqual(['七点三十五保留任务']);
    expect(reverted.operationHistory!.find(o => o.id === first.operation!.id)?.state).toBe(
      'undone',
    );
    expect(later.db.tasks).toHaveLength(2);
    expect(() => reverseOperation(reverted, first.operation!.id)).toThrow('已撤销');
  });
  it('撤销早先删除只补回该记录，不抹去后来新增或无关修改', () => {
    const first = add();
    const second = add(first.db, '后续保留');
    const request = prepareDeletion(second.db, { items: [{ kind: 'task', id: first.id }] });
    const deleted = recordOperation(
      second.db,
      confirmDeletion(second.db, request, allModules),
      '删除',
    );
    const modified = saveRecord(
      deleted.db,
      'task',
      { ...recordInput(deleted.db.tasks[0]), note: '后来备注' },
      second.id,
    ).db;
    const third = add(modified, '第三条');
    const restored = reverseOperation(third.db, deleted.operation!.id);
    expect(restored.tasks.map(t => t.title)).toEqual(['七点半任务', '后续保留', '第三条']);
    expect(restored.tasks[1].note).toBe('后来备注');
  });
  it('撤销早先修改只还原目标，后续其他记录变化保留', () => {
    const first = add();
    const modified = recordOperation(
      first.db,
      saveRecord(first.db, 'task', { ...recordInput(first.db.tasks[0]), title: '新标题' }, first.id)
        .db,
      '改名',
    );
    const later = add(modified.db, '后续任务');
    const restored = reverseOperation(later.db, modified.operation!.id);
    expect(restored.tasks.map(t => t.title)).toEqual(['七点半任务', '后续任务']);
  });
  it('同一目标后来修改冲突，不覆盖后续字段，也不标记已撤销', () => {
    const first = add();
    const later = saveRecord(
      first.db,
      'task',
      { ...recordInput(first.db.tasks[0]), note: '保留后来备注' },
      first.id,
    ).db;
    expect(() => reverseOperation(later, first.operation!.id)).toThrow('后来已被修改');
    expect(later.tasks[0].note).toBe('保留后来备注');
    expect(later.operationHistory![0].state).toBe('applied');
  });
  it('撤销一个新增所依赖的后续日程存在时拒绝，不静默删关联', () => {
    const first = add();
    const event = saveRecord(first.db, 'event', {
      title: '后来关联日程',
      start: '2026-10-10T10:00',
      end: '2026-10-10T11:00',
      taskId: first.id,
    });
    expect(() => reverseOperation(event.db, first.operation!.id)).toThrow('后续记录');
    expect(event.db.tasks).toHaveLength(1);
    expect(event.db.events).toHaveLength(1);
  });
  it('一组多个目标有一个冲突时整组拒绝', () => {
    const first = add();
    const second = add(first.db, '乙');
    const request = prepareDeletion(second.db, {
      items: second.db.tasks.map(t => ({ kind: 'task', id: t.id })),
    });
    const deleted = recordOperation(
      second.db,
      confirmDeletion(second.db, request, allModules),
      '批量删除',
    );
    const conflict = { ...deleted.db, tasks: [first.db.tasks[0]] };
    expect(() => reverseOperation(conflict, deleted.operation!.id)).toThrow('后来已被修改');
    expect(deleted.db.tasks).toHaveLength(0);
  });
  it('收款撤销联动账目，之后另一笔收款和记录都保留', () => {
    const p = saveProject(emptyDatabase(), {
      title: '课程',
      student: '合成学生',
      category: '课程辅导',
      billingMode: 'manual',
    });
    const s = saveSession(p.db, {
      projectId: p.record.id,
      title: '课程事项',
      kind: 'milestone',
      status: 'done',
      due: '2026-10-10',
      expectedCents: 30000,
    });
    const payment = receivePayment(s.db, {
      sessionId: s.record.id,
      amountCents: 10000,
      date: '2026-10-10',
    });
    const first = recordOperation(s.db, payment.db, '第一笔到账');
    const later = receivePayment(first.db, {
      sessionId: s.record.id,
      amountCents: 5000,
      date: '2026-10-10',
    });
    const next = reverseOperation(later.db, first.operation!.id);
    expect(next.tutoring.payments.map(p => p.id)).toEqual([later.record.id]);
    expect(next.transactions).toHaveLength(1);
    expect(next.transactions[0].amountCents).toBe(5000);
    expect(next.tutoring.sessions).toHaveLength(1);
  });
  it('撤销无记录分类可以，后续有记录使用分类则提示冲突', () => {
    const original = emptyDatabase();
    const added = recordOperation(original, addCategory(original, 'task', '新分类'), '新增分类');
    expect(reverseOperation(added.db, added.operation!.id).categoryCatalog.task).toEqual([]);
    const used = saveRecord(added.db, 'task', { title: '后来任务', category: '新分类' }).db;
    expect(() => reverseOperation(used, added.operation!.id)).toThrow('分类已被后续记录');
  });
  it('自动记住的分类在撤销记录后仍可选择，无差异不伪造操作', () => {
    const first = add();
    expect(reverseOperation(first.db, first.operation!.id).categoryCatalog.task).toContain('工作');
    expect(recordOperation(first.db, first.db, '重复保存').operation).toBeUndefined();
  });
  it('导入/全库替换也记录差异，撤销后保留新增加的无关记录', () => {
    const first = add();
    const replacement = add(emptyDatabase(), '备份内任务');
    const imported = recordOperation(first.db, replacement.db, '导入备份');
    const later = add(imported.db, '导入后新增');
    const next = reverseOperation(later.db, imported.operation!.id);
    expect(next.tasks.map(t => t.title)).toEqual(['七点半任务', '导入后新增']);
  });
  it('旧数据库没有操作历史时可正常载入，不能捏造历史撤销', () => {
    const db = databaseSchema.parse(emptyDatabase());
    expect(db.operationHistory).toBeUndefined();
    expect(() => reverseOperation(db, 'missing')).toThrow('不在保留');
  });
  it('200次容量边界仅淘汰撤销历史，不删除业务记录', () => {
    let db = emptyDatabase();
    for (let i = 0; i < 205; i++) db = add(db, `测试${i}`).db;
    expect(db.operationHistory).toHaveLength(200);
    expect(db.tasks).toHaveLength(205);
  });
  it('超大操作明确不可逐项撤销，业务数据仍完整保存', () => {
    const row = saveRecord(emptyDatabase(), 'task', {
      title: '容量样本',
      note: '测'.repeat(2000),
    }).record;
    const huge = databaseSchema.parse({
      ...emptyDatabase(),
      tasks: Array.from({ length: 600 }, (_, i) => ({ ...row, id: `capacity-${i}` })),
    });
    const saved = recordOperation(emptyDatabase(), huge, '大批量导入');
    expect(saved.db.tasks).toHaveLength(600);
    expect(saved.operation!.unavailable).toContain('过大');
    expect(saved.operation!.changes).toEqual([]);
    expect(() => reverseOperation(saved.db, saved.operation!.id)).toThrow('过大');
  });
  it('篡改操作记录的id/重复条目拒绝，记录仍保留', () => {
    const first = add();
    const invalid = structuredClone(first.db);
    invalid.operationHistory![0].changes[0].before = { ...first.db.tasks[0], id: 'other' };
    expect(() => reverseOperation(invalid, first.operation!.id)).toThrow('编号不一致');
    const duplicated = structuredClone(first.db);
    duplicated.operationHistory![0].changes.push(duplicated.operationHistory![0].changes[0]);
    expect(() => reverseOperation(duplicated, first.operation!.id)).toThrow('记录重复');
  });
  it('撤销已撤销的操作不能重放，当前业务数据一致', () => {
    const first = add();
    const next = reverseOperation(first.db, first.operation!.id);
    expect(business(next).tasks).toHaveLength(0);
    expect(() => reverseOperation(next, first.operation!.id)).toThrow();
  });
  it('一次确认删除两条独立任务，仍可只撤销其中一条', () => {
    const first = add();
    const second = add(first.db, '第二项');
    const request = prepareDeletion(second.db, {
      items: second.db.tasks.map(row => ({ kind: 'task', id: row.id })),
    });
    const next = confirmDeletionWithHistory(second.db, request, allModules);
    expect(next.tasks).toHaveLength(0);
    expect(next.operationHistory).toHaveLength(4);
    const earlierDelete = next.operationHistory![1];
    expect(reverseOperation(next, earlierDelete.id).tasks.map(t => t.title)).toEqual([
      '七点半任务',
    ]);
  });
  it('批量删除任务和关联日程可以恢复，先撤销后续依赖操作', () => {
    const first = add();
    const e = saveRecord(first.db, 'event', {
      title: '关联日程',
      taskId: first.id,
      start: '2026-10-10T10:00',
      end: '2026-10-10T11:00',
    });
    const request = prepareDeletion(e.db, {
      items: [
        { kind: 'task', id: first.id },
        { kind: 'event', id: e.record.id },
      ],
    });
    const next = confirmDeletionWithHistory(e.db, request, allModules);
    expect(() => reverseOperation(next, next.operationHistory![1].id)).toThrow('后来已被修改');
    const restoredEvent = reverseOperation(next, next.operationHistory![0].id);
    const restored = reverseOperation(restoredEvent, next.operationHistory![1].id);
    expect(restored.tasks).toHaveLength(1);
    expect(restored.events[0].taskId).toBe(first.id);
  });
});
it('同一助手指令两次独立新增可分别撤销，失败整轮不留操作日志', async () => {
  let count = 0;
  const transport = vi.fn<Transport>().mockImplementation(async () =>
    ++count < 3
      ? {
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    id: `c${count}`,
                    type: 'function',
                    function: {
                      name: 'create_task',
                      arguments: JSON.stringify({ title: `独立任务${count}`, category: '工作' }),
                    },
                  },
                ],
              },
            },
          ],
        }
      : { choices: [{ finish_reason: 'stop', message: { content: '已添加两项' } }] },
  );
  const options = {
    db: emptyDatabase(),
    text: '新增两个独立任务',
    apiKey: 'synthetic',
    model: 'test',
    provider: 'deepseek' as const,
    transport,
  };
  const result = await runAgent(options);
  expect(result.db.operationHistory).toHaveLength(2);
  const earlier = result.db.operationHistory![1];
  expect(reverseOperation(result.db, earlier.id).tasks.map(t => t.title)).toEqual(['独立任务2']);
  const entry = makeChatEntry(
    'assistant',
    '已添加两项',
    { provider: 'deepseek', model: 'test' },
    'session',
    { operationIds: [earlier.id] },
  );
  expect(
    conversationHistory([entry], reverseOperation(result.db, earlier.id).operationHistory)[0]
      .content,
  ).toContain('单独撤销');
  count = 0;
  transport.mockImplementation(async () =>
    ++count === 1
      ? {
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    id: 'create',
                    type: 'function',
                    function: {
                      name: 'create_task',
                      arguments: JSON.stringify({ title: '未保存', category: '工作' }),
                    },
                  },
                ],
              },
            },
          ],
        }
      : Promise.reject(Error('断网')),
  );
  await expect(runAgent(options)).rejects.toThrow('断网');
  expect(options.db.operationHistory).toBeUndefined();
});

it('助手提交合并增量，保留等待期间的无关手动记录及逐笔撤销', () => {
  const base = emptyDatabase();
  const staged = add(base, '助手的任务');
  const manual = add(base, '等待期间手动记录');
  const merged = mergeStagedDatabase(base, staged.db, manual.db);
  expect(merged.tasks.map(row => row.title)).toEqual(['等待期间手动记录', '助手的任务']);
  expect(merged.operationHistory).toHaveLength(2);
  const undone = reverseOperation(merged, staged.operation!.id);
  expect(undone.tasks.map(row => row.title)).toEqual(['等待期间手动记录']);
});
it('助手读取的集合后来变化时整轮拒绝，不覆盖用户已完成的任务', () => {
  const created = add();
  const staged = saveRecord(
    created.db,
    'task',
    { ...recordInput(created.db.tasks[0]), title: '助手改名' },
    created.id,
  ).db;
  const manual = saveRecord(
    created.db,
    'task',
    { ...recordInput(created.db.tasks[0]), status: 'done' },
    created.id,
  ).db;
  expect(() => mergeStagedDatabase(created.db, staged, manual, ['tasks'])).toThrow('本轮未保存');
  expect(manual.tasks[0].status).toBe('done');
  expect(manual.tasks[0].title).toBe('七点半任务');
});
it('未声明读集也不能覆盖同一行的并发更改，其他集合不受影响', () => {
  const created = add();
  const staged = saveRecord(
    created.db,
    'task',
    { ...recordInput(created.db.tasks[0]), title: '助手改名' },
    created.id,
  ).db;
  const manual = saveRecord(
    created.db,
    'task',
    { ...recordInput(created.db.tasks[0]), status: 'done' },
    created.id,
  ).db;
  expect(() => mergeStagedDatabase(created.db, staged, manual)).toThrow('等待期间已被修改');
});
