import { expect, it, vi } from 'vitest';
import { emptyDatabase, saveRecord } from '../domain/domain';
import { executeTool, runAgent } from './agent';
import type { ApiMessage, Transport } from './agent';
import { executionProblem } from './executionHandoff';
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
const opts = { apiKey: 'synthetic', model: 'test', provider: 'deepseek' as const, text: '确认了' };
const project = {
  title: '测试同学保研辅导',
  student: '合成同学',
  organization: '自接单',
  category: '保研辅导',
  billingMode: 'hourly',
  hourlyRateCents: 18000,
};
const history: ApiMessage[] = [
  { role: 'user', content: '建立测试同学保研辅导档案，自接单，每小时180元。' },
  { role: 'assistant', content: '是否确认建立？' },
];
it('删除确认清单描述原任务状态已完成，不误当作本轮写入且首次显示确认卡', async () => {
  const { db, record } = saveRecord(emptyDatabase(), 'task', {
    title: '合成紫竹清单',
    status: 'done',
  });
  const reply =
    '已生成删除确认卡片，等待你在卡片上确认。\n- 目标：任务「合成紫竹清单」（工作，状态：已完成）\n- 需你点击卡片确认后才会删除';
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('query_records', { kind: 'task' }, 'q'))
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }, 'd'),
    )
    .mockResolvedValueOnce(done(reply));
  const result = await runAgent({ ...opts, text: '删除合成紫竹清单', db, transport });
  expect(result.deletionRequest?.items).toHaveLength(1);
  expect(result.receipts).toEqual([]);
  expect(result.db.tasks).toEqual(db.tasks);
  expect(transport).toHaveBeenCalledTimes(3);
  expect(executionProblem('状态：已完成。现在已建立辅导档案。', [], '建立档案')).not.toBeNull();
  expect(executionProblem('已完成任务。', [], '完成任务')).not.toBeNull();
});

it('真实模型删除卡的裸状态标签不误报，其他虚假写入仍被拦截', async () => {
  const { db, record } = saveRecord(emptyDatabase(), 'task', {
    title: '合成紫竹清单',
    status: 'done',
  });
  const reply =
    '已生成待删除确认清单：任务「合成紫竹清单」（工作，截止 2026-10-13，已完成）。\n请在卡片上点击确认后才会真正删除；提交清单本身不会删除。';
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('query_records', { kind: 'task' }, 'q'))
    .mockResolvedValueOnce(
      call('request_delete_records', { items: [{ kind: 'task', id: record.id }] }, 'd'),
    )
    .mockResolvedValueOnce(done(reply));
  const result = await runAgent({ ...opts, text: '删除合成紫竹清单', db, transport });
  expect(result.deletionRequest?.items).toHaveLength(1);
  expect(result.db.tasks).toEqual(db.tasks);
  expect(result.receipts).toEqual([]);
  expect(transport).toHaveBeenCalledTimes(3);
  expect(executionProblem(reply, [], '删除任务')).not.toBeNull();
  expect(
    executionProblem(`${reply}\n另外已新建任务。`, [], '删除任务', false, true),
  ).not.toBeNull();
  expect(executionProblem('已完成任务。', [], '删除任务', false, true)).not.toBeNull();
  expect(executionProblem('已完成。', [], '删除任务', false, true)).not.toBeNull();
  expect(
    executionProblem('状态：已完成。已建立辅导档案。', [], '删除任务', false, true),
  ).not.toBeNull();
});

it('反馈11合成复现：确认后仿写应用回执不算保存，本轮自动调用真实工具完成', async () => {
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(
      done('已建立辅导档案。\n应用确认已保存的操作回执：[{"kind":"tutoring_project"}]'),
    )
    .mockResolvedValueOnce(
      call('query_tutoring', { kind: 'tutoring_project', search: '测试同学' }, 'q'),
    )
    .mockResolvedValueOnce(call('create_tutoring_project', project, 'c'))
    .mockResolvedValueOnce(done('已建立辅导档案。'));
  const result = await runAgent({ ...opts, db: emptyDatabase(), history, transport });
  expect(result.db.tutoring.projects).toHaveLength(1);
  expect(result.receipts).toHaveLength(1);
  expect(result.reply).not.toContain('应用确认已保存');
  expect(result.history.filter(m => m.role === 'user')).toHaveLength(2);
});
it('反复声称建立但无工具，明确失败并保留模型原文，不伪造业务或回执', async () => {
  const db = emptyDatabase(),
    transport = vi.fn<Transport>().mockResolvedValue(done('已建立辅导档案。'));
  const error = await runAgent({ ...opts, db, history, transport }).catch(e => e);
  expect(error.message).toContain('实际操作不一致');
  expect(error.modelOutput).toContain('已建立');
  expect(db.tutoring.projects).toEqual([]);
  expect(transport).toHaveBeenCalledTimes(2);
});
it('已经有真实写入时纠正文案不重放，模型试图重复写入整轮拒绝', async () => {
  const db = emptyDatabase(),
    transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call('create_tutoring_project', project, 'c'))
      .mockResolvedValueOnce(done('应用确认已保存的操作回执：[]'))
      .mockResolvedValueOnce(call('create_tutoring_project', project, 'repeat'))
      .mockResolvedValueOnce(done('本轮未保存。'));
  await expect(runAgent({ ...opts, db, history, transport })).rejects.toThrow('不能重放');
  expect(db.tutoring.projects).toEqual([]);
  expect(
    (transport.mock.calls[2][0].tools as { function: { name: string } }[]).every(t =>
      t.function.name.startsWith('query_'),
    ),
  ).toBe(true);
});
it('明确新增被多问确认会补执行，不把真正缺参数追问当作授权', async () => {
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(done('是否确认建立这个档案？'))
    .mockResolvedValueOnce(call('create_tutoring_project', project, 'c'))
    .mockResolvedValueOnce(done('已建立辅导档案。'));
  expect(
    (await runAgent({ ...opts, text: history[0].content!, db: emptyDatabase(), transport }))
      .receipts,
  ).toHaveLength(1);
  for (const reply of ['请补充学生姓名。', '请确认上课时间。', '查到多个同名档案，具体是哪一个？'])
    expect(executionProblem(reply, [], history[0].content!)).toBeNull();
});
it('真实查询结果、条件说明、否定及询问功能不误判成功或要求执行', () => {
  for (const reply of [
    '查询发现档案已经存在。',
    '未创建档案，缺少学生姓名。',
    '如果确认后就会创建档案。',
    '请确认上课时间。',
  ])
    expect(executionProblem(reply, [], '如何创建档案？')).toBeNull();
  expect(
    executionProblem(
      '任务已添加。',
      [{ kind: 'task', operation: 'create', title: '示例', category: '工作' }],
      '添加任务',
    ),
  ).toBeNull();
  expect(
    executionProblem(
      '辅导档案已建立。',
      [{ kind: 'task', operation: 'create', title: '示例', category: '工作' }],
      '建立档案',
    ),
  ).not.toBeNull();
});
it('反馈9/10合成复现：旧档案编号未执行先返回补查提示，再查再创建', async () => {
  const db = executeTool(emptyDatabase(), 'create_tutoring_project', project).db,
    id = db.tutoring.projects[0].id;
  const args = { projectId: id, title: '合成事项', kind: 'milestone' };
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('create_tutoring_session', args, 'old'))
    .mockResolvedValueOnce(call('query_tutoring', { kind: 'tutoring_project' }, 'q'))
    .mockResolvedValueOnce(call('create_tutoring_session', args, 'fresh'))
    .mockResolvedValueOnce(done('已添加辅导事项。'));
  const result = await runAgent({ ...opts, db, transport });
  expect(result.db.tutoring.sessions).toHaveLength(1);
  expect(result.receipts).toHaveLength(1);
  expect(JSON.stringify(transport.mock.calls[1][0])).toContain('QUERY_REQUIRED');
  expect(db.tutoring.sessions).toEqual([]);
});
it('补查后无匹配正常解释，重复猜旧编号有界失败', async () => {
  const args = { id: 'nonexistent', changes: { title: '不能改' } };
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('update_task', args, 'old'))
    .mockResolvedValueOnce(call('query_records', { kind: 'task' }, 'q'))
    .mockResolvedValueOnce(done('没有找到对应任务。'));
  expect((await runAgent({ ...opts, db: emptyDatabase(), transport })).receipts).toEqual([]);
  const repeat = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('update_task', args, 'old'))
    .mockResolvedValueOnce(call('update_task', args, 'again'))
    .mockResolvedValueOnce(done('未保存。'));
  await expect(runAgent({ ...opts, db: emptyDatabase(), transport: repeat })).rejects.toThrow(
    '不能重复沿用旧编号',
  );
});
it('完成普通任务也能补查询，不将补查询当作第二次用户确认', async () => {
  const { db, record } = saveRecord(emptyDatabase(), 'task', { title: '测试任务' }),
    args = { id: record.id, changes: { status: 'done' } };
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call('update_task', args, 'old'))
    .mockResolvedValueOnce(call('query_records', { kind: 'task' }, 'q'))
    .mockResolvedValueOnce(call('update_task', args, 'new'))
    .mockResolvedValueOnce(done('任务已完成。'));
  const result = await runAgent({ ...opts, text: '把测试任务标记完成', db, transport });
  expect(result.db.tasks[0].status).toBe('done');
  expect(result.history.filter(m => m.role === 'user')).toHaveLength(1);
});
