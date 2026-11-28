import { expect, it, vi } from 'vitest';
import { emptyDatabase, newId, saveRecord } from '../domain/domain';
import { allModules } from '../domain/modules';
import { makeReviewReport, reviewSvg } from './reviewReport';
import { applyDraftRows, extractDrafts } from './assistantDrafts';
import type { DraftRow } from './assistantDrafts';
import type { Transport } from './aiTransport';
import { reverseOperation } from '../domain/operations';
import { saveProject, saveSession, receivePayment } from '../domain/tutoring';

const draft = (changes: Partial<DraftRow> = {}): DraftRow => ({
  id: newId(),
  kind: 'task',
  title: '草稿事项',
  category: '工作',
  note: '',
  date: null,
  start: null,
  end: null,
  amountCents: null,
  flow: 'expense',
  needs: '',
  ...changes,
});
it('兼容真实模型的空可选字段，但不能把不明确收支方向的账目猜成支出', async () => {
  const row = {
    kind: 'task',
    title: '合成紫竹清单',
    category: '工作任务',
    note: null,
    date: '2026-10-12',
    start: null,
    end: null,
    amountCents: null,
    flow: null,
    needs: null,
  };
  const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
  const reply =
    (item: unknown): Transport =>
    async () => ({
      choices: [
        {
          finish_reason: 'stop',
          message: { content: JSON.stringify({ rows: [item], notes: [] }) },
        },
      ],
    });
  const plan = await extractDrafts('明天完成清单', config, 'synthetic', reply(row));
  expect(plan.rows[0].note).toBe('');
  expect(plan.rows[0].needs).toBe('');
  expect(applyDraftRows(emptyDatabase(), plan.rows, allModules).db.tasks).toHaveLength(1);
  await expect(
    extractDrafts(
      '记一笔费用',
      config,
      'synthetic',
      reply({ ...row, kind: 'transaction', amountCents: 1250 }),
    ),
  ).rejects.toThrow('草稿格式');
});
it('可视化复盘以本地记录计算，跨年周、重叠日程裁剪，任务不冒充完成次数', () => {
  let db = saveRecord(emptyDatabase(), 'task', {
    title: '跨年到期',
    category: '工作',
    due: '2027-01-01',
    status: 'done',
  }).db;
  db = saveRecord(db, 'task', { title: '无日期不计入', category: '学习', status: 'done' }).db;
  db = saveRecord(db, 'event', {
    title: '跨周活动',
    category: '工作',
    start: '2026-12-27T23:00',
    end: '2026-12-28T01:00',
  }).db;
  db = saveRecord(db, 'event', {
    title: '重叠活动',
    category: '运动',
    start: '2026-12-28T00:00',
    end: '2026-12-28T00:30',
  }).db;
  db = saveRecord(db, 'transaction', {
    title: '午餐',
    category: '餐饮',
    date: '2027-01-01',
    kind: 'expense',
    amountCents: 2810,
  }).db;
  const report = makeReviewReport(db, allModules, '2027-01-01', 'week');
  expect(report.start).toBe('2026-12-28');
  expect(report.end).toBe('2027-01-03');
  expect(report.time.reduce((sum, row) => sum + row.value, 0)).toBe(90);
  expect(report.expense[0].value).toBe(2810);
  expect(report.metrics[0].value).toBe('1 / 1 件');
  expect(report.notes.join()).toContain('不是本期实际完成次数');
  expect(report.sources.some(row => row.title === '无日期不计入')).toBe(false);
});
it('辅导收款不重复计入收入，应收与当前待收分开，关闭模块不泄露其记录', () => {
  const project = saveProject(emptyDatabase(), {
    title: '统计课程',
    student: '合成学生',
    category: '课程辅导',
    billingMode: 'manual',
  });
  const session = saveSession(project.db, {
    projectId: project.record.id,
    title: '统计课时',
    kind: 'lesson',
    status: 'done',
    due: '2026-10-10',
    actualMinutes: 120,
    expectedCents: 28000,
  });
  const paid = receivePayment(session.db, {
    sessionId: session.record.id,
    amountCents: 11000,
    date: '2026-10-11',
  });
  const report = makeReviewReport(paid.db, allModules, '2026-10-11');
  expect(report.metrics.find(row => row.label === '本期实际收入')?.value).toBe('¥110.00');
  expect(report.metrics.find(row => row.label === '当前全部待收款')?.value).toBe('¥170.00');
  expect(report.metrics.find(row => row.label === '本期实际辅导课时')?.value).toBe('0 小时');
  const closed = makeReviewReport(
    paid.db,
    { tasks: false, calendar: false, ledger: false, tutoring: false, fitness: false, focus: false },
    '2026-10-11',
  );
  expect(closed.sources).toEqual([]);
  expect(closed.metrics).toEqual([]);
});
it('复盘数字来自快照，固定SVG转义标签内容且来源截断不截断合计', () => {
  let db = emptyDatabase();
  for (let i = 0; i < 205; i++)
    db = saveRecord(db, 'transaction', {
      title: '样本' + i,
      category: i === 0 ? '<script>恶意</script>' : '餐饮',
      date: '2026-10-11',
      kind: 'expense',
      amountCents: 100,
    }).db;
  const report = makeReviewReport(db, allModules, '2026-10-11');
  expect(report.sourceCount).toBe(205);
  expect(report.sources).toHaveLength(200);
  expect(report.metrics.find(row => row.label === '本期支出')?.value).toBe('¥205.00');
  const svg = reviewSvg(report);
  expect(svg).toContain('205.00');
  expect(svg).not.toContain('<script>');
  expect(svg).toContain('&lt;script&gt;');
  expect(reviewSvg(report)).toBe(svg);
});
it('草稿只有确认时写入，多条原子保存，重复提交不重复添加且可单笔撤销', () => {
  const original = emptyDatabase(),
    rows = [
      draft({ title: '事项一' }),
      draft({
        kind: 'transaction',
        title: '午餐',
        date: '2026-10-11',
        amountCents: 2800,
        category: '餐饮',
      }),
    ];
  const result = applyDraftRows(original, rows, allModules);
  expect(original.tasks).toEqual([]);
  expect(result.db.tasks[0].id).toBe(rows[0].id);
  expect(result.db.operationHistory).toHaveLength(2);
  const again = applyDraftRows(result.db, rows, allModules);
  expect(again.receipts).toEqual([]);
  expect(again.db.transactions).toHaveLength(1);
  const undo = reverseOperation(result.db, result.db.operationHistory![1].id);
  expect(undo.tasks).toEqual([]);
  expect(undo.transactions).toHaveLength(1);
  expect(() =>
    applyDraftRows(original, [rows[0], draft({ kind: 'transaction' })], allModules),
  ).toThrow();
  expect(original.tasks).toEqual([]);
});
it('日程冲突、关闭模块和已修改的草稿记录阻止覆盖；允许冲突才保存', () => {
  const db = saveRecord(emptyDatabase(), 'event', {
    title: '已有活动',
    category: '工作',
    start: '2026-10-11T09:00',
    end: '2026-10-11T10:00',
  }).db;
  const row = draft({
    kind: 'event',
    title: '重叠草稿',
    start: '2026-10-11T09:30',
    end: '2026-10-11T10:30',
  });
  expect(() => applyDraftRows(db, [row], allModules)).toThrow('时间冲突');
  expect(applyDraftRows(db, [row], allModules, true).db.events).toHaveLength(2);
  expect(() => applyDraftRows(db, [row], { ...allModules, calendar: false }, true)).toThrow(
    '模块已关闭',
  );
  const task = draft(),
    saved = applyDraftRows(emptyDatabase(), [task], allModules).db,
    changed = saveRecord(saved, 'task', { title: '后续修改', category: '工作' }, task.id).db;
  expect(() => applyDraftRows(changed, [task], allModules)).toThrow('已经保存并被修改');
  expect(changed.tasks[0].title).toBe('后续修改');
});
it('AI资料提取只返回草稿，缺项保留，工具调用与截断均不接收', async () => {
  const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
  const transport = vi.fn<Transport>().mockResolvedValue({
    choices: [
      {
        finish_reason: 'stop',
        message: {
          content: JSON.stringify({
            rows: [{ kind: 'event', title: '开会', category: '工作', needs: '缺少起止时间' }],
            notes: ['辅导收款需通过辅导模块办理'],
          }),
        },
      },
    ],
  });
  const plan = await extractDrafts('开会，另有辅导收款', config, 'synthetic', transport);
  expect(plan.rows[0].start).toBeNull();
  expect(plan.rows[0].end).toBeNull();
  expect(transport.mock.calls[0][0]).not.toHaveProperty('tools');
  const invalid = vi.fn<Transport>().mockResolvedValue({
    choices: [{ finish_reason: 'tool_calls', message: { content: '准备写入', tool_calls: [{}] } }],
  });
  await expect(extractDrafts('安排', config, 'synthetic', invalid)).rejects.toThrow('操作请求');
});
