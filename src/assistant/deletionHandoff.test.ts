import { expect, it, vi } from 'vitest';
import { runAgent } from './agent';
import type { Transport } from './agent';
import { emptyDatabase, saveRecord } from '../domain/domain';
import { needsDeletionCard } from './deletionHandoff';
import { allModules } from '../domain/modules';

const done = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { content } }] });
const call = (name: string, args: unknown, id = name) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
      },
    },
  ],
});
const fixture = () => saveRecord(emptyDatabase(), 'task', { title: '周报', category: '工作' });
const options = {
  text: '删除周报',
  apiKey: 'synthetic',
  model: 'test',
  provider: 'deepseek' as const,
};

it.each([
  '请确认删除周报。',
  '是否确认删除？',
  '删除周报需要你确认。',
  '请回复“确认删除”。',
  '点击下方确认按钮来删除。',
  '已为你删除周报。',
  '删除清单已准备，等待确认。',
  'Please confirm deletion.',
  '确定要删除这条任务吗？',
  '是否删除这两条日程？',
  '删除这笔账目，可以吗？',
  '请确定是否删除周报。',
])('识别无卡片的文字交接：%s', reply => expect(needsDeletionCard(reply)).toBe(true));
it.each([
  '找到两个周报：工作和学习，具体删哪一个？',
  '没有找到叫周报的任务。',
  '这条课时已有收款，不能直接删除。',
  '已标记任务完成。',
  '请确认上课时间。',
  '删除功能需要先查询具体记录。',
  '标记完成不需要删除确认。',
])('澄清/无匹配/限制/普通回复不触发：%s', reply => expect(needsDeletionCard(reply)).toBe(false));
it.each([
  '可以',
  '好的。',
  '谢谢！',
  '怎么删除任务？',
  '为什么删除要确认？',
  '请解释一下删除功能。',
])('回应旧卡片或询问功能不自动补发：%s', request =>
  expect(needsDeletionCard('删除任务需要确认，请点击确认删除。', request)).toBe(false),
);
it('功能问题中明确提出删除仍可补卡', () =>
  expect(needsDeletionCard('请确认删除。', '能不能帮我删除周报？')).toBe(true));
it.each(['不需要确认删除，这里只是介绍界面。', '未成功删除，记录仍在。'])(
  '不会将否定表述当成交接：%s',
  reply => expect(needsDeletionCard(reply)).toBe(false),
);

it.each([false, true])('模型%s先查询再只回文字，也在同一用户轮次补齐确认卡片', async queried => {
  const { db, record } = fixture();
  const transport = vi.fn<Transport>();
  if (queried)
    transport.mockResolvedValueOnce(call('query_records', { kind: 'task', search: '周报' }));
  transport.mockResolvedValueOnce(done('请确认删除周报。'));
  if (!queried)
    transport.mockResolvedValueOnce(call('query_records', { kind: 'task', search: '周报' }));
  transport
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }),
    )
    .mockResolvedValueOnce(done('等待确认删除。'));
  const result = await runAgent({ ...options, db, transport });
  expect(result.deletionRequest?.items).toMatchObject([{ kind: 'task', id: record.id }]);
  expect(result.db).toEqual(db);
  expect(result.receipts).toEqual([]);
  expect(result.history.filter(m => m.role === 'user')).toEqual([
    { role: 'user', content: '删除周报' },
  ]);
  const repair = transport.mock.calls[queried ? 2 : 1][0];
  expect(
    (repair.tools as { function: { name: string } }[]).every(
      t =>
        t.function.name.startsWith('query_') ||
        ['request_delete_records', 'void_tutoring_payment'].includes(t.function.name),
    ),
  ).toBe(true);
});
it('重复文字确认有界中止，保留回复与失败上下文，不死循环也不删除', async () => {
  const { db } = fixture();
  const transport = vi.fn<Transport>().mockResolvedValue(done('请确认删除周报。'));
  const error = await runAgent({ ...options, db, transport }).catch(e => e);
  expect(error.message).toContain('未能生成删除确认清单');
  expect(error.modelOutput).toContain('请确认');
  expect(transport).toHaveBeenCalledTimes(2);
  expect(db.tasks).toHaveLength(1);
});
it('补卡时断网保留原因和原回复，原始记录不变', async () => {
  const { db } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(done('请确认删除周报。'))
    .mockRejectedValueOnce(Error('网络断开'));
  const error = await runAgent({ ...options, db, transport }).catch(e => e);
  expect(error.message).toContain('网络断开');
  expect(error.modelOutput).toContain('请确认删除');
  expect(db.tasks).toHaveLength(1);
});
it('已经正常发卡不会多调用模型', async () => {
  const { db, record } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('query_records', { kind: 'task' }))
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }),
    )
    .mockResolvedValueOnce(done('请确认删除。'));
  expect((await runAgent({ ...options, db, transport })).deletionRequest).toBeDefined();
  expect(transport).toHaveBeenCalledTimes(3);
});
it('补卡不会重放已完成写入，也不能调用未暴露的修改工具', async () => {
  const { db, record } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('create_task', { title: '新任务', category: '工作' }))
    .mockResolvedValueOnce(done('请确认删除周报。'))
    .mockResolvedValueOnce(call('update_task', { id: record.id, changes: { status: 'done' } }))
    .mockResolvedValueOnce(done('未保存。'));
  await expect(runAgent({ ...options, db, transport })).rejects.toThrow('补充删除确认时不能执行');
  expect(db.tasks).toHaveLength(1);
  expect(db.tasks[0].status).toBe('todo');
});
it.each(['找到两条周报，请说明工作还是学习。', '没有匹配的任务，请提供准确名称。'])(
  '自动补办后允许真实澄清：%s',
  async reply => {
    const { db } = fixture();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(done('请确认删除周报。'))
      .mockResolvedValueOnce(done(reply));
    const result = await runAgent({ ...options, db, transport });
    expect(result.deletionRequest).toBeUndefined();
    expect(result.reply).toBe(reply);
    expect(result.db).toEqual(db);
  },
);
it('补卡不能使用历史编号或猜测编号', async () => {
  const { db, record } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(done('请确认删除周报。'))
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }),
    )
    .mockResolvedValueOnce(done('未保存。'));
  await expect(runAgent({ ...options, db, transport })).rejects.toThrow('本轮查询');
  expect(db.tasks).toHaveLength(1);
});
it('关闭模块不会调用模型或生成删除清单', async () => {
  const { db } = fixture();
  const transport = vi.fn<Transport>();
  const result = await runAgent({
    ...options,
    text: '删除周报任务',
    db,
    transport,
    modules: { ...allModules, tasks: false },
  });
  expect(transport).not.toHaveBeenCalled();
  expect(result.deletionRequest).toBeUndefined();
  expect(result.db).toEqual(db);
});
it('混合指令补卡成功只保留一次新增，内部补办指令不泄漏到下轮历史', async () => {
  const { db, record } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('create_task', { title: '会议准备', category: '工作' }))
    .mockResolvedValueOnce(done('新任务已添加，请确认删除周报。'))
    .mockResolvedValueOnce(call('query_records', { kind: 'task', search: '周报' }))
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }),
    )
    .mockResolvedValueOnce(done('请确认删除。'));
  const result = await runAgent({ ...options, text: '新增会议准备，删除周报', db, transport });
  expect(result.receipts).toHaveLength(1);
  expect(result.db.tasks).toHaveLength(2);
  expect(result.deletionRequest?.items).toHaveLength(1);
  expect(result.history.some(m => m.role === 'system')).toBe(false);
  expect(db.tasks).toHaveLength(1);
});
it('补卡不能绕过10轮上限，持续查询仍会中止且保留原数据', async () => {
  const { db } = fixture();
  let count = 0;
  const transport = vi
    .fn<Transport>()
    .mockImplementation(async () =>
      ++count === 1
        ? done('请确认删除。')
        : call('query_records', { kind: 'task' }, 'query-' + count),
    );
  await expect(runAgent({ ...options, db, transport })).rejects.toThrow('步骤超过上限');
  expect(transport).toHaveBeenCalledTimes(10);
  expect(db.tasks).toHaveLength(1);
});
it('真实服务回归：歧义追问后沿用上一轮编号，在同一轮返回工具反馈并重新查询发卡', async () => {
  const { db, record } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }, 'old-id'),
    )
    .mockResolvedValueOnce(call('query_records', { kind: 'task', search: '周报' }, 'fresh'))
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }, 'fresh-delete'),
    )
    .mockResolvedValueOnce(done('请确认删除。'));
  const result = await runAgent({
    ...options,
    text: '就删周报那条',
    db,
    transport,
    history: [
      { role: 'user', content: '删掉一个任务' },
      { role: 'assistant', content: '具体要删哪一个？' },
    ],
  });
  expect(result.deletionRequest?.items[0].id).toBe(record.id);
  expect(result.db).toEqual(db);
  expect(result.history.filter(m => m.role === 'user')).toHaveLength(2);
  const toolFeedback = result.history.find(m => m.role === 'tool' && m.tool_call_id === 'old-id')!;
  expect(JSON.parse(toolFeedback.content!).saved).toBe(false);
  expect(transport).toHaveBeenCalledTimes(4);
});
it('自动重新查询无匹配时只解释，绝不生成旧编号清单', async () => {
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: 'old-id' }] }, 'old'),
    )
    .mockResolvedValueOnce(
      call('query_records', { kind: 'task', search: '已经不存在的任务' }, 'query'),
    )
    .mockResolvedValueOnce(done('没有找到匹配记录，可能已被删除。'));
  const result = await runAgent({ ...options, db: emptyDatabase(), transport });
  expect(result.deletionRequest).toBeUndefined();
  expect(result.db.tasks).toHaveLength(0);
});
it('自动重新查询仍复用未核实编号时有界失败', async () => {
  const { db, record } = fixture();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }, 'old1'),
    )
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }, 'old2'),
    )
    .mockResolvedValueOnce(done('未保存，需要重新查询。'));
  await expect(runAgent({ ...options, db, transport })).rejects.toThrow('不能猜测或沿用');
  expect(transport).toHaveBeenCalledTimes(3);
  expect(db.tasks).toHaveLength(1);
});
