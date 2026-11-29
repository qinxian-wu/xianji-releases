import { describe, expect, it, vi } from 'vitest';
import { executeTool, runAgent, type Transport } from './agent';
import { emptyDatabase, saveRecord } from '../domain/domain';
import { allModules } from '../domain/modules';
import { reverseOperation } from '../domain/operations';

function fixture(count = 35) {
  let db = emptyDatabase();
  for (let i = 0; i < count; i++)
    db = saveRecord(db, 'transaction', {
      title: `合成账目${i}`,
      kind: i % 2 ? 'income' : 'expense',
      category: `原类别${i % 15}`,
      amountCents: 1000 + i,
      date: '2026-11-30',
      note: `备注${i}`,
    }).db;
  return db;
}
const call = (name: string, args: unknown, id: string) => ({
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
const done = { choices: [{ finish_reason: 'stop', message: { content: '已修改账目分类。' } }] };
const options = {
  text: '把这些账目全部改成新分类',
  apiKey: 'synthetic',
  provider: 'deepseek' as const,
  model: 'deepseek-flash',
};

describe('大批账目分类事务', () => {
  it('35笔跨类别一次提交，保留其他字段，整批可撤销且保留之后无关记录', async () => {
    const db = fixture();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('query_records', { kind: 'transaction', limit: 100 }, 'q'))
      .mockResolvedValueOnce(
        call(
          'batch_reclassify_transactions',
          { ids: db.transactions.map(t => t.id), category: '统一类别' },
          'b',
        ),
      )
      .mockResolvedValueOnce({
        choices: [
          { finish_reason: 'stop', message: { content: '已创建统一类别，并修改35笔账目分类。' } },
        ],
      });
    const result = await runAgent({ ...options, db, transport });
    expect(result.db.transactions.map(({ category, updatedAt, ...row }) => row)).toEqual(
      db.transactions.map(({ category, updatedAt, ...row }) => row),
    );
    expect(result.db.transactions.every(t => t.category === '统一类别')).toBe(true);
    expect(result.db.categoryCatalog.expense).toContain('统一类别');
    expect(result.db.categoryCatalog.income).toContain('统一类别');
    expect(result.receipts).toHaveLength(2);
    expect(db.transactions[0].category).toBe('原类别0');
    const extra = saveRecord(result.db, 'task', { title: '后来的独立任务' }).db;
    const restored = reverseOperation(extra, result.db.operationHistory!.at(-1)!.id);
    expect(restored.transactions).toEqual(db.transactions);
    expect(restored.tasks[0].title).toBe('后来的独立任务');
  });
  it('不存在、重复编号与关闭记账模块均拒绝，原数据不变', () => {
    const db = fixture(2),
      id = db.transactions[0].id;
    for (const ids of [
      [id, 'missing'],
      [id, id],
    ])
      expect(() =>
        executeTool(db, 'batch_reclassify_transactions', { ids, category: '新类别' }),
      ).toThrow();
    expect(() =>
      executeTool(
        db,
        'batch_reclassify_transactions',
        { ids: [id], category: '新类别' },
        { ...allModules, ledger: false },
      ),
    ).toThrow('关闭');
    expect(db.transactions[0].category).toBe('原类别0');
  });
  it('批量操作的每个编号都必须来自本轮查询', async () => {
    const db = fixture(2);
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('query_records', { kind: 'transaction', limit: 1 }, 'q'))
      .mockResolvedValueOnce(
        call(
          'batch_reclassify_transactions',
          { ids: db.transactions.map(t => t.id), category: '新类别' },
          'b',
        ),
      )
      .mockResolvedValue({
        choices: [{ finish_reason: 'stop', message: { content: '需要重新查询' } }],
      });
    await expect(runAgent({ ...options, db, transport })).rejects.toThrow('未保存');
    expect(db.transactions.map(t => t.category)).toEqual(['原类别0', '原类别1']);
  });
  it('分页查询可读全结果，不遗漏超出单页的账目', () => {
    const db = fixture(105);
    const first = executeTool(db, 'query_records', { kind: 'transaction', limit: 100 }).result as {
      records: { id: string }[];
    };
    const last = executeTool(db, 'query_records', {
      kind: 'transaction',
      limit: 100,
      offset: 100,
    }).result;
    expect(first).toMatchObject({ total: 105, truncated: true, nextOffset: 100 });
    expect(last).toMatchObject({
      total: 105,
      truncated: false,
      nextOffset: null,
      records: db.transactions.slice(100),
    });
  });
  it('逐笔模型执行超过旧10轮/24次上限仍可完成35笔', async () => {
    const db = fixture();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('query_records', { kind: 'transaction', limit: 100 }, 'q'));
    db.transactions.forEach((row, i) =>
      transport.mockResolvedValueOnce(
        call('update_transaction', { id: row.id, changes: { category: '批次' } }, `u${i}`),
      ),
    );
    transport.mockResolvedValueOnce(done);
    const result = await runAgent({ ...options, db, transport });
    expect(result.db.transactions.every(t => t.category === '批次')).toBe(true);
    expect(result.receipts).toHaveLength(35);
  });
  it('暂存后模型输出截断，整个批次回滚', async () => {
    const db = fixture(2);
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('query_records', { kind: 'transaction' }, 'q'))
      .mockResolvedValueOnce(
        call(
          'batch_reclassify_transactions',
          { ids: db.transactions.map(t => t.id), category: '新类别' },
          'b',
        ),
      )
      .mockResolvedValue({
        choices: [{ finish_reason: 'length', message: { content: '未完整' } }],
      });
    await expect(runAgent({ ...options, db, transport })).rejects.toThrow('未保存');
    expect(db.transactions[0].category).toBe('原类别0');
    expect(db.operationHistory ?? []).toHaveLength(0);
  });
});
