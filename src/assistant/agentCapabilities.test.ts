import { expect, it, vi } from 'vitest';
import { agentTools, executeTool, runAgent } from './agent';
import type { ApiMessage, Transport } from './agent';
import { AgentFailure } from './agentFailure';
import { emptyDatabase } from '../domain/domain';
import { allModules } from '../domain/modules';

const options = { apiKey: 'synthetic-only', provider: 'deepseek' as const, model: 'test' };
const reply = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { content } }] });
const call = (name: string, args: unknown, id: string) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        content: '',
        tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
      },
    },
  ],
});
const toolNames = (payload: Record<string, unknown>) =>
  (payload.tools as { function: { name: string } }[]).map(t => t.function.name);
const lastResult = (payload: Record<string, unknown>) => {
  const messages = payload.messages as ApiMessage[];
  return JSON.parse(messages.filter(m => m.role === 'tool').at(-1)!.content!);
};

it('上一轮已有档案、本轮事项查询为空时，仍能看到并使用新增、完成和修改能力', async () => {
  const seeded = executeTool(emptyDatabase(), 'create_tutoring_project', {
    title: '测试电工课程',
    student: '合成学生甲',
    category: '课程辅导',
    billingMode: 'hourly',
    hourlyRateCents: 14000,
  });
  const db = seeded.db,
    project = db.tutoring.projects[0];
  const history: ApiMessage[] = [
    { role: 'user', content: '为测试课程建档' },
    {
      role: 'assistant',
      content: `档案编号 ${project.id}。旧版回复：没有创建课时接口，只能手动新增。`,
    },
  ];
  let round = 0;
  const transport = vi.fn<Transport>(async payload => {
    expect(toolNames(payload)).toEqual(
      agentTools.filter(t => t.function.name !== 'prepare_phone_action').map(t => t.function.name),
    );
    switch (round++) {
      case 0:
        return call('query_tutoring', { kind: 'tutoring_session', projectId: project.id }, 'empty');
      case 1:
        expect(lastResult(payload).records).toEqual([]);
        return call(
          'query_tutoring',
          { kind: 'tutoring_project', projectId: project.id },
          'project',
        );
      case 2:
        expect(lastResult(payload).records[0].id).toBe(project.id);
        return call(
          'update_tutoring_project',
          { id: project.id, changes: { plan: '测试新计划' } },
          'plan',
        );
      case 3:
        return call(
          'create_tutoring_session',
          {
            projectId: project.id,
            title: '测试首次课',
            kind: 'lesson',
            start: '2026-10-03T09:00',
            end: '2026-10-03T11:00',
            hourlyRateCents: 5500,
          },
          'lesson',
        );
      case 4:
        return call(
          'complete_tutoring_session',
          { id: lastResult(payload).record.id, actualMinutes: 120, note: '已申请，尚未到账' },
          'done',
        );
      default:
        return reply('已保存首次课，待收110元；长期时薪140元不变。');
    }
  });
  const result = await runAgent({
    ...options,
    db,
    history,
    text: '把计划改成测试新计划，并登记10月3日9点至11点已完成的首次课，首次55元每小时，已申请但未到账',
    transport,
  });
  expect(result.db.tutoring.projects[0]).toMatchObject({
    plan: '测试新计划',
    hourlyRateCents: 14000,
  });
  expect(result.db.tutoring.sessions).toHaveLength(1);
  expect(result.db.tutoring.sessions[0]).toMatchObject({
    status: 'done',
    actualMinutes: 120,
    expectedCents: 11000,
  });
  expect(result.db.tutoring.payments).toEqual([]);
  expect(result.db.transactions).toEqual([]);
  expect(db.tutoring.sessions).toEqual([]);
  expect(db.tutoring.projects[0].plan).toBe('');
  expect(transport).toHaveBeenCalledTimes(6);
});

it('只有辅导开启时，跨轮收款接口始终可见，到账1000元只生成一笔关联收入', async () => {
  let db = executeTool(emptyDatabase(), 'create_tutoring_project', {
    title: '测试保研辅导',
    student: '合成学生乙',
    category: '保研辅导',
    billingMode: 'manual',
  }).db;
  db = executeTool(db, 'create_tutoring_session', {
    projectId: db.tutoring.projects[0].id,
    title: '测试辅导阶段',
    kind: 'milestone',
    status: 'done',
    expectedCents: 100000,
  }).db;
  const session = db.tutoring.sessions[0];
  const modules = {
    tasks: false,
    calendar: false,
    ledger: false,
    tutoring: true,
    fitness: false,
    focus: false,
  };
  const history: ApiMessage[] = [
    { role: 'user', content: '登记测试辅导阶段已完成，应收1000元' },
    { role: 'assistant', content: '旧版回复：没有收款和修改档案接口，只能手动操作。' },
  ];
  let round = 0;
  const transport = vi.fn<Transport>(async payload => {
    const names = toolNames(payload);
    for (const name of [
      'create_tutoring_session',
      'complete_tutoring_session',
      'create_tutoring_payment',
      'update_tutoring_project',
      'update_tutoring_payment',
      'request_delete_records',
    ])
      expect(names).toContain(name);
    expect(names).not.toContain('create_transaction');
    expect(names).not.toContain('update_task');
    switch (round++) {
      case 0:
        return call(
          'query_tutoring',
          { kind: 'tutoring_session', projectId: session.projectId },
          'query',
        );
      case 1:
        return call(
          'create_tutoring_payment',
          { sessionId: lastResult(payload).records[0].id, amountCents: 100000, date: '2026-10-10' },
          'paid',
        );
      default:
        return reply('已登记到账1000元，已同步账本一次。');
    }
  });
  const result = await runAgent({
    ...options,
    db,
    modules,
    history,
    text: '这笔测试保研辅导已到账1000元，日期2026-10-10，登记收款',
    transport,
  });
  expect(result.db.tutoring.payments).toHaveLength(1);
  expect(result.db.transactions).toHaveLength(1);
  expect(result.db.tutoring.payments[0]).toMatchObject({
    sessionId: session.id,
    amountCents: 100000,
    transactionId: result.db.transactions[0].id,
  });
  expect(result.db.transactions[0]).toMatchObject({
    kind: 'income',
    amountCents: 100000,
    date: '2026-10-10',
  });
  expect(db.transactions).toEqual([]);
  expect(transport).toHaveBeenCalledTimes(3);
});

it('完整接口不放松当前轮查询要求，历史编号不能直接用于新增、完成、修改或收款', async () => {
  let db = executeTool(emptyDatabase(), 'create_tutoring_project', {
    title: '测试档案',
    student: '合成学生丙',
    category: '保研辅导',
    billingMode: 'manual',
  }).db;
  const project = db.tutoring.projects[0];
  db = executeTool(db, 'create_tutoring_session', {
    projectId: project.id,
    title: '测试事项',
    kind: 'milestone',
    status: 'done',
    expectedCents: 100000,
  }).db;
  const session = db.tutoring.sessions[0];
  const history: ApiMessage[] = [
    { role: 'assistant', content: JSON.stringify({ project, session }) },
  ];
  for (const [name, args] of [
    ['create_tutoring_session', { projectId: project.id, title: '不能保存', kind: 'milestone' }],
    ['complete_tutoring_session', { id: session.id, expectedCents: 100000 }],
    ['update_tutoring_project', { id: project.id, changes: { plan: '不能保存' } }],
    ['create_tutoring_payment', { sessionId: session.id, amountCents: 100000, date: '2026-10-10' }],
  ] as const) {
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(call(name, args, 'unqueried'))
      .mockResolvedValueOnce(reply('需要先重新查询准确记录，本轮没有保存。'));
    await expect(
      runAgent({ ...options, db, history, text: '测试操作', transport }),
    ).rejects.toBeInstanceOf(AgentFailure);
    expect(toolNames(transport.mock.calls[0][0])).toContain(name);
    expect(db.tutoring.projects[0].plan).toBe('');
    expect(db.tutoring.sessions).toHaveLength(1);
    expect(db.tutoring.payments).toEqual([]);
  }
});

it('关闭辅导模块时，完整工具列表仍不包含任何辅导读写接口', async () => {
  const transport = vi.fn<Transport>().mockResolvedValue(reply('有什么需要安排的？'));
  await runAgent({
    ...options,
    db: emptyDatabase(),
    modules: { ...allModules, tutoring: false },
    text: '你好',
    transport,
  });
  const names = toolNames(transport.mock.calls[0][0]);
  expect(names.some(n => n.includes('tutoring') || n === 'query_income_summary')).toBe(false);
  expect(names).toContain('update_task');
  expect(names).toContain('request_delete_records');
});
