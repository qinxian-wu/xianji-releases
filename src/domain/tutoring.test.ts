import { describe, expect, it, vi } from 'vitest';
import { databaseSchema, emptyDatabase, saveRecord } from './domain';
import { executeTool, runAgent } from '../assistant/agent';
import type { Transport } from '../assistant/agent';
import {
  completeSession,
  hourlyFee,
  periodRange,
  receivePayment,
  saveProject,
  saveSession,
  sessionConflicts,
  tutoringTotals,
  updatePayment,
  voidPayment,
} from './tutoring';

const projectInput = {
  title: '小林数学',
  student: '小林',
  organization: '江南研学长',
  category: '课程辅导',
  billingMode: 'hourly',
  hourlyRateCents: 15000,
  plan: '每周巩固基础',
  note: '持续记录',
};
function fixture() {
  const p = saveProject(emptyDatabase(), projectInput);
  return saveSession(p.db, {
    projectId: p.record.id,
    title: '函数复习',
    kind: 'lesson',
    start: '2026-10-10T09:00',
    end: '2026-10-10T10:30',
    status: 'done',
    actualMinutes: 90,
    expectedCents: 22500,
    note: '已完成函数专题',
  });
}
const response = (name: string, args: unknown, id = 'tool-1') => ({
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
const done = { choices: [{ finish_reason: 'stop', message: { content: '处理完成' } }] };
const ai = {
  text: '处理辅导事项',
  apiKey: 'test-not-real',
  provider: 'deepseek' as const,
  model: 'deepseek-flash',
};
describe('辅导档案、应收与实际收入', () => {
  it('自定义来源在零档案时也保留并可查询，同名添加不重复', () => {
    let db = executeTool(emptyDatabase(), 'create_tutoring_source', { name: ' 校友转介 ' }).db;
    db = executeTool(db, 'create_tutoring_source', { name: '校友转介' }).db;
    expect(db.tutoring.projects).toHaveLength(0);
    expect(db.tutoring.sources.filter(s => s === '校友转介')).toHaveLength(1);
    expect(executeTool(db, 'query_tutoring_sources', {}).result).toMatchObject({
      sources: expect.arrayContaining(['研学长', '保研人', '自接单', '校友转介']),
    });
  });
  it('对话完成课时由程序按原单价计算，应收明确指定过时保留原值', () => {
    const p = saveProject(emptyDatabase(), projectInput);
    const s = saveSession(p.db, {
      projectId: p.record.id,
      title: '待上课程',
      kind: 'lesson',
      start: '2026-10-10T09:00',
      end: '2026-10-10T10:00',
    });
    const completed = completeSession(s.db, s.record.id, { actualMinutes: 90 });
    expect(completed.record.expectedCents).toBe(22500);
    const custom = executeTool(completed.db, 'update_tutoring_session', {
      id: s.record.id,
      changes: { expectedCents: 20000 },
    }).db;
    expect(
      completeSession(custom, s.record.id, { note: '补充教学记录' }).record.expectedCents,
    ).toBe(20000);
    expect(
      executeTool(custom, 'complete_tutoring_session', { id: s.record.id, expectedCents: 0 }).db
        .tutoring.sessions[0].expectedCents,
    ).toBe(0);
  });
  it('旧公共备份显式补空辅导数据，保留已有公共记录；新备份完整往返', () => {
    const { tutoring: _t, ...old } = saveRecord(emptyDatabase(), 'task', {
      title: '已有任务',
      category: '工作',
    }).db;
    const migrated = databaseSchema.parse(old);
    expect(migrated.tutoring.projects).toEqual([]);
    expect(migrated.tasks[0].title).toBe('已有任务');
    const f = fixture();
    const paid = receivePayment(f.db, {
      sessionId: f.record.id,
      amountCents: 22500,
      date: '2026-10-11',
    }).db;
    expect(databaseSchema.parse(JSON.parse(JSON.stringify(paid)))).toEqual(paid);
  });
  it('档案修改保留未提及的机构、计划与备注，不重算历史课时单价', () => {
    const f = fixture();
    const id = f.db.tutoring.projects[0].id;
    const changed = executeTool(f.db, 'update_tutoring_project', {
      id,
      changes: { hourlyRateCents: 20000 },
    }).db;
    expect(changed.tutoring.projects[0]).toMatchObject({
      organization: '江南研学长',
      plan: '每周巩固基础',
      note: '持续记录',
      hourlyRateCents: 20000,
    });
    expect(changed.tutoring.sessions[0]).toMatchObject({
      hourlyRateCents: 15000,
      expectedCents: 22500,
    });
  });
  it('自定义来源与不同辅导类型可持续保存，辅导节点无需虚构上课时间', () => {
    const p = saveProject(emptyDatabase(), {
      ...projectInput,
      organization: '校友转介',
      category: '保研辅导',
      billingMode: 'manual',
      hourlyRateCents: null,
    });
    const s = saveSession(p.db, {
      projectId: p.record.id,
      title: '修改个人陈述',
      kind: 'milestone',
      due: '2026-10-20',
      status: 'done',
      expectedCents: 30000,
    });
    expect(s.record).toMatchObject({
      start: null,
      end: null,
      actualMinutes: null,
      expectedCents: 30000,
    });
    expect(s.db.tutoring.projects[0].organization).toBe('校友转介');
  });
  it('完成产生应收但不产生收入，收到钱后仅一次同步入账', () => {
    const f = fixture();
    expect(f.db.transactions).toHaveLength(0);
    expect(tutoringTotals(f.db.tutoring)).toEqual({
      minutes: 90,
      expectedCents: 22500,
      paidCents: 0,
      outstandingCents: 22500,
    });
    const paid = receivePayment(f.db, {
      sessionId: f.record.id,
      amountCents: 22500,
      date: '2026-10-11',
    }).db;
    expect(paid.transactions).toHaveLength(1);
    expect(paid.transactions[0]).toMatchObject({
      kind: 'income',
      category: '辅导收入',
      date: '2026-10-11',
      amountCents: 22500,
    });
    expect(tutoringTotals(paid.tutoring).outstandingCents).toBe(0);
    expect(() =>
      receivePayment(paid, { sessionId: f.record.id, amountCents: 1, date: '2026-10-11' }),
    ).toThrow();
  });
  it('支持分次收款，更正金额/日期只改对应账目，撤销收款恢复应收', () => {
    const f = fixture();
    const first = receivePayment(f.db, {
      sessionId: f.record.id,
      amountCents: 10000,
      date: '2026-10-11',
    });
    const second = receivePayment(first.db, {
      sessionId: f.record.id,
      amountCents: 5000,
      date: '2026-10-12',
    });
    const changed = updatePayment(second.db, first.record.id, {
      amountCents: 12000,
      date: '2026-10-13',
      note: '更正日期',
    }).db;
    expect(changed.transactions).toHaveLength(2);
    expect(changed.transactions[0]).toMatchObject({ amountCents: 12000, date: '2026-10-13' });
    const next = voidPayment(changed, first.record.id);
    expect(next.transactions).toHaveLength(1);
    expect(tutoringTotals(next.tutoring).outstandingCents).toBe(17500);
  });
  it('阻止未完成收款、超额、负金额、损坏关联、已收款事项取消及调低应收', () => {
    const f = fixture();
    const paid = receivePayment(f.db, {
      sessionId: f.record.id,
      amountCents: 20000,
      date: '2026-10-11',
    }).db;
    for (const changes of [{ expectedCents: 10000 }, { status: 'cancelled' }])
      expect(() =>
        executeTool(paid, 'update_tutoring_session', { id: f.record.id, changes }),
      ).toThrow();
    expect(() =>
      receivePayment(f.db, { sessionId: f.record.id, amountCents: -1, date: '2026-10-11' }),
    ).toThrow();
    expect(() => databaseSchema.parse({ ...paid, transactions: [] })).toThrow();
    const planned = executeTool(f.db, 'update_tutoring_session', {
      id: f.record.id,
      changes: { status: 'planned' },
    }).db;
    expect(() =>
      receivePayment(planned, { sessionId: f.record.id, amountCents: 1, date: '2026-10-11' }),
    ).toThrow();
  });
  it('分钟计费四舍五入到分，时间与金额输入拒绝无效值', () => {
    expect(hourlyFee(10001, 30)).toBe(5001);
    const f = fixture();
    for (const changes of [
      { start: '2026-02-30T09:00' },
      { end: '2026-10-10T08:00' },
      { actualMinutes: 1.5 },
      { expectedCents: 1.1 },
    ])
      expect(() =>
        executeTool(f.db, 'update_tutoring_session', { id: f.record.id, changes }),
      ).toThrow();
  });
  it('排课同时检测普通日程和辅导冲突，接续时间不重叠，已取消不占时间', () => {
    const f = fixture();
    const db = saveRecord(f.db, 'event', {
      title: '会议',
      start: '2026-10-10T11:00',
      end: '2026-10-10T12:00',
    }).db;
    expect(
      sessionConflicts(db, {
        start: '2026-10-10T10:00',
        end: '2026-10-10T11:30',
        status: 'planned',
      }),
    ).toEqual(['会议', '函数复习']);
    expect(
      sessionConflicts(db, {
        start: '2026-10-10T10:30',
        end: '2026-10-10T11:00',
        status: 'planned',
      }),
    ).toEqual([]);
    expect(
      sessionConflicts(db, {
        start: '2026-10-10T09:00',
        end: '2026-10-10T12:00',
        status: 'cancelled',
      }),
    ).toEqual([]);
  });
  it('日周月年界限正确，周一至周日支持跨年，闰年二月与全年边界正确', () => {
    expect(periodRange('2026-01-01', 'day')).toEqual({ from: '2026-01-01', to: '2026-01-01' });
    expect(periodRange('2026-01-01', 'week')).toEqual({ from: '2025-12-29', to: '2026-01-04' });
    expect(periodRange('2026-01-04', 'week')).toEqual({ from: '2025-12-29', to: '2026-01-04' });
    expect(periodRange('2024-02-20', 'month')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(periodRange('2026-07-10', 'year')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
  it('收入查询按到账日期归属，全部收入与辅导收入分开且不计应收', () => {
    const f = fixture();
    let db = receivePayment(f.db, {
      sessionId: f.record.id,
      amountCents: 22500,
      date: '2026-11-01',
    }).db;
    db = saveRecord(db, 'transaction', {
      title: '工资',
      kind: 'income',
      category: '工资',
      amountCents: 10000,
      date: '2026-11-01',
    }).db;
    expect(
      executeTool(db, 'query_income_summary', { period: 'month', anchor: '2026-10-10' }).result,
    ).toMatchObject({ incomeCents: 0, tutoringIncomeCents: 0 });
    expect(
      executeTool(db, 'query_income_summary', { period: 'day', anchor: '2026-11-01' }).result,
    ).toMatchObject({ incomeCents: 32500, tutoringIncomeCents: 22500 });
  });
});
describe('辅导对话工具的查询约束与事务', () => {
  it('先查询事项再收款，回执与账本一致，输入数据库不被原地改写', async () => {
    const f = fixture();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(response('query_tutoring', { kind: 'tutoring_session' }, 'q'))
      .mockResolvedValueOnce(
        response(
          'create_tutoring_payment',
          { sessionId: f.record.id, amountCents: 22500, date: '2026-10-11' },
          'p',
        ),
      )
      .mockResolvedValueOnce(done);
    const result = await runAgent({ ...ai, db: f.db, transport });
    expect(result.db.tutoring.payments).toHaveLength(1);
    expect(result.db.transactions).toHaveLength(1);
    expect(f.db.transactions).toHaveLength(0);
    expect(result.receipts[0].kind).toBe('tutoring_payment');
  });
  it('未经本轮查询不能修改档案、增加子事项、收款或撤销收款', async () => {
    const f = fixture();
    for (const [name, args] of [
      ['update_tutoring_project', { id: f.db.tutoring.projects[0].id, changes: { title: '改名' } }],
      ['create_tutoring_payment', { sessionId: f.record.id, amountCents: 100, date: '2026-10-11' }],
      ['void_tutoring_payment', { id: 'guessed' }],
      [
        'create_tutoring_session',
        { projectId: f.db.tutoring.projects[0].id, title: '猜测档案', kind: 'milestone' },
      ],
    ] as const) {
      const transport = vi
        .fn<Transport>()
        .mockResolvedValueOnce(response(name, args))
        .mockResolvedValueOnce(done);
      await expect(runAgent({ ...ai, db: f.db, transport })).rejects.toThrow('全部改动未保存');
    }
  });
  it('中断或收款步骤失败整轮不提交，即使前面的档案修改已暂存', async () => {
    const f = fixture();
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(response('query_tutoring', { kind: 'tutoring_project' }, 'q'))
      .mockResolvedValueOnce(
        response(
          'update_tutoring_project',
          { id: f.db.tutoring.projects[0].id, changes: { title: '暂存修改' } },
          'u',
        ),
      )
      .mockRejectedValueOnce(Error('network stopped'));
    await expect(runAgent({ ...ai, db: f.db, transport })).rejects.toThrow('network stopped');
    expect(f.db.tutoring.projects[0].title).toBe('小林数学');
  });
  it('相同内容的新调用编号也不能在一轮内重复收款', async () => {
    const f = fixture();
    const args = { sessionId: f.record.id, amountCents: 10000, date: '2026-10-11' };
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce(response('query_tutoring', { kind: 'tutoring_session' }, 'q'))
      .mockResolvedValueOnce(response('create_tutoring_payment', args, 'p1'))
      .mockResolvedValueOnce(response('create_tutoring_payment', args, 'p2'))
      .mockResolvedValueOnce(done);
    await expect(runAgent({ ...ai, db: f.db, transport })).rejects.toThrow('全部改动未保存');
    expect(f.db.tutoring.payments).toHaveLength(0);
  });
});
