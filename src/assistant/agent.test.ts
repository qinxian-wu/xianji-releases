import { describe, expect, it, vi } from 'vitest';
import { agentTools, executeTool, runAgent } from './agent';
import { emptyDatabase, saveRecord } from '../domain/domain';
import type { Transport } from './agent';

const done = (content = '已处理') => ({
  choices: [{ finish_reason: 'stop', message: { content } }],
});
const call = (name: string, args: unknown, id = 'call-1') => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        content: null,
        tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
      },
    },
  ],
});
const options = {
  text: '帮我记午餐',
  apiKey: 'test-not-a-real-key',
  model: 'test-model',
  provider: 'deepseek' as const,
};
describe('工具执行与事务', () => {
  it('创建必须分类，类别查询精确筛选，改名称保留类别', () => {
    expect(() => executeTool(emptyDatabase(), 'create_task', { title: '未分好类' })).toThrow();
    const first = executeTool(emptyDatabase(), 'create_task', { title: '周报', category: '工作' });
    const second = executeTool(first.db, 'create_task', { title: '读书', category: '学习' });
    expect(
      executeTool(second.db, 'query_records', { kind: 'task', category: '工作' }).result,
    ).toMatchObject({ total: 1, records: [{ title: '周报', category: '工作' }] });
    const edited = executeTool(second.db, 'update_task', {
      id: second.db.tasks[0].id,
      changes: { title: '周报改名' },
    });
    expect(edited.db.tasks[0].category).toBe('工作');
    for (const name of ['create_task', 'create_event', 'create_transaction'])
      expect(
        agentTools.find(t => t.function.name === name)?.function.parameters.required,
      ).toContain('category');
  });
  it('工具 JSON schema 能生成，修改工具字段没有默认值', () => {
    const tools = agentTools.filter(t => t.function.name.startsWith('update_'));
    expect(tools.map(tool => tool.function.name)).toEqual(
      expect.arrayContaining([
        'update_task',
        'update_event',
        'update_transaction',
        'update_tutoring_project',
        'update_tutoring_session',
        'update_tutoring_payment',
        'update_tutoring_source',
      ]),
    );
    tools.forEach(tool =>
      expect(JSON.stringify(tool.function.parameters)).not.toContain('"default"'),
    );
  });
  it('修改标题保留已有日期、优先级、状态与备注', () => {
    const { db, record } = saveRecord(emptyDatabase(), 'task', {
      title: '旧标题',
      note: '保留备注',
      due: '2026-10-13',
      priority: 'high',
      status: 'done',
    });
    const next = executeTool(db, 'update_task', { id: record.id, changes: { title: '新标题' } }).db
      .tasks[0];
    expect(next).toMatchObject({
      title: '新标题',
      note: '保留备注',
      due: '2026-10-13',
      priority: 'high',
      status: 'done',
    });
  });
  it('更新部分字段仍执行跨字段日程校验', () => {
    const { db, record } = saveRecord(emptyDatabase(), 'event', {
      title: '阅读',
      start: '2026-10-10T09:00',
      end: '2026-10-10T10:00',
    });
    expect(() =>
      executeTool(db, 'update_event', { id: record.id, changes: { start: '2026-10-10T11:00' } }),
    ).toThrow();
  });
  it('拒绝未声明的工具、字段和不存在的记录', () => {
    expect(() => executeTool(emptyDatabase(), 'delete_all', {})).toThrow();
    expect(() =>
      executeTool(emptyDatabase(), 'create_task', { title: 'x', execute: 'rm' }),
    ).toThrow();
    expect(() =>
      executeTool(emptyDatabase(), 'update_task', { id: 'missing', changes: { title: 'x' } }),
    ).toThrow();
  });
  it('查询不会把无日期任务计入指定日期，账目聚合不受返回条数限制', () => {
    let db = saveRecord(emptyDatabase(), 'task', { title: '无日期' }).db;
    const queried = executeTool(db, 'query_records', {
      kind: 'task',
      dateFrom: '2026-10-10',
    }).result;
    expect(queried).toMatchObject({ total: 0 });
    for (let i = 0; i < 3; i++)
      db = saveRecord(db, 'transaction', {
        title: '餐饮',
        kind: 'expense',
        amountCents: 1001,
        category: '餐饮',
        date: '2026-10-10',
      }).db;
    expect(
      executeTool(db, 'query_records', { kind: 'transaction', limit: 1 }).result,
    ).toMatchObject({ total: 3, truncated: true, totals: { expenseCents: 3003 } });
  });
  it('完成工具往返后返回待保存数据，原始数据库不被修改', async () => {
    const db = emptyDatabase();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(
        call('create_transaction', {
          title: '午餐',
          kind: 'expense',
          amountCents: 2800,
          category: '餐饮',
          date: '2026-10-10',
        }),
      )
      .mockResolvedValueOnce(done());
    const result = await runAgent({ ...options, db, transport });
    expect(db.transactions).toHaveLength(0);
    expect(result.db.transactions[0].amountCents).toBe(2800);
    expect(result.receipts).toEqual([
      { kind: 'transaction', operation: 'create', title: '午餐', category: '餐饮' },
    ]);
    const body = transport.mock.calls[1][0];
    expect(body.messages).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'tool', tool_call_id: 'call-1' })]),
    );
  });
  it('第二次网络调用失败不会产生部分写入', async () => {
    const db = emptyDatabase();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('create_task', { title: '任务', category: '工作' }))
      .mockRejectedValueOnce(new Error('network failure'));
    await expect(runAgent({ ...options, db, transport })).rejects.toThrow('network failure');
    expect(db.tasks).toHaveLength(0);
  });
  it('重复操作编号中止整个事务', async () => {
    const db = emptyDatabase();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValue(call('create_task', { title: '不要重复', category: '工作' }));
    await expect(runAgent({ ...options, db, transport })).rejects.toThrow('重复操作编号');
    expect(db.tasks).toHaveLength(0);
  });
  it('模型输出被截断时不保存暂存结果', async () => {
    const db = emptyDatabase();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('create_task', { title: '任务', category: '工作' }))
      .mockResolvedValueOnce({
        choices: [{ finish_reason: 'length', message: { content: '未完成' } }],
      });
    await expect(runAgent({ ...options, db, transport })).rejects.toThrow('回复未完成');
    expect(db.tasks).toHaveLength(0);
  });
  it('不把全部记录预先传给模型，仅在查询后发送相关内容', async () => {
    const db = saveRecord(emptyDatabase(), 'task', { title: '私密记录占位' }).db;
    const transport = vi.fn<Transport>().mockResolvedValue(done('你好'));
    await runAgent({ ...options, db, transport });
    expect(JSON.stringify(transport.mock.calls[0][0])).not.toContain('私密记录占位');
  });
  it('阻止未经本轮查询的修改', async () => {
    const { db, record } = saveRecord(emptyDatabase(), 'task', { title: '原任务' });
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('update_task', { id: record.id, changes: { title: '猜测修改' } }))
      .mockResolvedValueOnce(done('需要查询'));
    await expect(runAgent({ ...options, db, transport })).rejects.toThrow('本轮全部改动未保存');
    expect(db.tasks[0].title).toBe('原任务');
  });
  it('查询后可修改同一记录', async () => {
    const { db, record } = saveRecord(emptyDatabase(), 'task', {
      title: '原任务',
      priority: 'high',
    });
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('query_records', { kind: 'task' }, 'q1'))
      .mockResolvedValueOnce(
        call('update_task', { id: record.id, changes: { title: '改好' } }, 'u1'),
      )
      .mockResolvedValueOnce(done());
    const result = await runAgent({ ...options, db, transport });
    expect(result.db.tasks[0]).toMatchObject({ title: '改好', priority: 'high' });
    expect(result.receipts).toHaveLength(1);
  });
  it('午夜结束日程不会出现在下一日查询中', () => {
    const { db } = saveRecord(emptyDatabase(), 'event', {
      title: '夜间',
      start: '2026-10-10T23:00',
      end: '2026-10-11T00:00',
    });
    expect(
      executeTool(db, 'query_records', {
        kind: 'event',
        dateFrom: '2026-10-11',
        dateTo: '2026-10-11',
      }).result,
    ).toMatchObject({ total: 0 });
  });
});
