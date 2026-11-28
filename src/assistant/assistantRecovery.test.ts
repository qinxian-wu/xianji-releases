import { expect, it, vi } from 'vitest';
import { executeTool, runAgent } from './agent';
import type { Transport } from './agent';
import { AgentFailure } from './agentFailure';
import { emptyDatabase } from '../domain/domain';
import { tutoringTotals } from '../domain/tutoring';
const options = {
  apiKey: 'synthetic-only',
  provider: 'deepseek' as const,
  model: 'test',
  text: '两门电工课各两课时，首次应收110元，已申请但未打款',
};
const reply = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { content } }] });
const tool = (name: string, args: unknown, id: string, content = '') => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        content,
        tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
      },
    },
  ],
});

it('未知操作保留回复和失败上下文，说明请求没有工具，下一句可以仍有上下文', async () => {
  const db = emptyDatabase();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(tool('create_task', { title: '不能部分保存', category: '工作' }, 'one'))
    .mockResolvedValueOnce(
      tool('apply_tutoring_salary', {}, 'two', '首次课应收 **110 元**，我准备记录申请情况。'),
    )
    .mockResolvedValueOnce(
      reply(
        '我用了不支持的操作，本轮没有保存。申请不等于到账；可以先登记待收款，请确认每课时多长。',
      ),
    );
  let failed: AgentFailure | undefined;
  try {
    await runAgent({ ...options, db, transport });
  } catch (e) {
    expect(e).toBeInstanceOf(AgentFailure);
    failed = e as AgentFailure;
  }
  expect(failed!.modelOutput).toContain('110');
  expect(failed!.explanation).toContain('每课时多长');
  expect(db.tasks).toHaveLength(0);
  expect(transport.mock.calls[2][0]).toMatchObject({ tool_choice: 'none' });
  expect(transport.mock.calls[2][0].tools).toBeUndefined();
  expect(failed!.history.some(m => m.tool_calls || m.role === 'tool')).toBe(false);
  const continuation = vi
    .fn<Transport>()
    .mockResolvedValue(reply('收到，请补充每课时分钟数和哪门是首次课，我会保留140元长期单价。'));
  const result = await runAgent({
    ...options,
    db,
    text: '可以',
    history: failed!.history,
    transport: continuation,
  });
  expect(JSON.stringify(continuation.mock.calls[0][0].messages)).toContain(options.text);
  expect(JSON.stringify(continuation.mock.calls[0][0].messages)).toContain('每课时多长');
  expect(result.reply).toContain('140');
});
it('说明失败或模型仍试图调用工具时保持回滚，不执行说明中的操作', async () => {
  for (const fallback of [
    () => Promise.reject(Error('offline')),
    () =>
      Promise.resolve(
        tool('create_task', { title: '绝不能执行', category: '工作' }, 'other', '伪造成功'),
      ),
  ]) {
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(tool('invented_tutoring_action', {}, 'bad', '已有有效文字'))
      .mockImplementationOnce(fallback);
    const db = emptyDatabase();
    try {
      await runAgent({ ...options, db, transport });
      throw Error('Must reject');
    } catch (e) {
      expect(e).toBeInstanceOf(AgentFailure);
      expect((e as AgentFailure).modelOutput).toBe('已有有效文字');
      expect((e as AgentFailure).explanation).toBe('');
    }
    expect(db.tasks).toHaveLength(0);
    expect(transport).toHaveBeenCalledTimes(2);
  }
});
it('截断及网络中断保留已收到的文字和未保存原因', async () => {
  const transport = vi.fn<Transport>().mockResolvedValue({
    choices: [{ finish_reason: 'length', message: { content: '已收到的部分回复 **110' } }],
  });
  try {
    await runAgent({ ...options, db: emptyDatabase(), transport });
    throw Error('Must reject');
  } catch (e) {
    expect(e).toBeInstanceOf(AgentFailure);
    expect((e as AgentFailure).modelOutput).toContain('110');
    expect((e as AgentFailure).history.at(-1)?.content).toContain('未保存');
  }
  expect(transport).toHaveBeenCalledTimes(1);
});
it('长期140、首次55×2小时=110，另一节140×2小时=280，申请未到账不生成收入', () => {
  let db = emptyDatabase();
  for (const [title, rate, expected, start, end] of [
    ['电工技术', 5500, 11000, '09:00', '11:00'],
    ['电工电子技术', 14000, 28000, '14:00', '16:00'],
  ] as const) {
    db = executeTool(db, 'create_tutoring_project', {
      title,
      student: '测试学生',
      category: '课程辅导',
      billingMode: 'hourly',
      hourlyRateCents: 14000,
    }).db;
    const project = db.tutoring.projects.at(-1)!;
    db = executeTool(db, 'create_tutoring_session', {
      projectId: project.id,
      title: `${title}本次课`,
      kind: 'lesson',
      hourlyRateCents: rate,
      start: `2026-10-10T${start}`,
      end: `2026-10-10T${end}`,
      note: '已申请薪资，尚未打款',
    }).db;
    const session = db.tutoring.sessions.at(-1)!;
    db = executeTool(db, 'complete_tutoring_session', { id: session.id, actualMinutes: 120 }).db;
    expect(db.tutoring.sessions.at(-1)?.expectedCents).toBe(expected);
    expect(db.tutoring.projects.at(-1)?.hourlyRateCents).toBe(14000);
  }
  expect(tutoringTotals(db.tutoring)).toMatchObject({
    expectedCents: 39000,
    paidCents: 0,
    outstandingCents: 39000,
  });
  expect(db.transactions).toHaveLength(0);
  expect(db.tutoring.payments).toHaveLength(0);
});
