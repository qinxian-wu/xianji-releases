import { expect, it } from 'vitest';
import { emptyDatabase, saveRecord } from './domain';
import {
  distribution,
  expenseDistribution,
  taskDistribution,
  calendarDistribution,
  eventMinutes,
  tutoringHours,
  incomeDistribution,
} from './statistics';
import { saveProject, saveSession, receivePayment, updatePayment } from './tutoring';
import { chartColors } from './chartColors';

it('餐饮与交通哈希碰撞也使用不同颜色，金额排序改变不交换颜色', () => {
  const ids = ['餐饮', '交通', '购物', '生活', '其他', '教育', '运动', '住房', '工资', '奖金'];
  const colors = chartColors(ids);
  expect(colors.get('餐饮')).not.toBe(colors.get('交通'));
  expect(new Set(colors.values()).size).toBe(ids.length);
  expect([...chartColors([...ids].reverse())]).toEqual([...colors]);
});

it('支出按分汇总类别，收入不混入；空值和非法占比不进入图表', () => {
  let db = emptyDatabase();
  for (const [category, amountCents, kind] of [
    ['餐饮', 1234, 'expense'],
    ['餐饮', 66, 'expense'],
    ['交通', 700, 'expense'],
    ['工资', 100000, 'income'],
  ] as const)
    db = saveRecord(db, 'transaction', {
      title: category,
      category,
      amountCents,
      kind,
      date: '2026-10-10',
    }).db;
  expect(expenseDistribution(db.transactions)).toEqual([
    { id: '餐饮', label: '餐饮', value: 1300, count: 2 },
    { id: '交通', label: '交通', value: 700, count: 1 },
  ]);
  expect(expenseDistribution([])).toEqual([]);
  expect(
    distribution(
      [0, -1, NaN, Infinity],
      () => '',
      n => n,
    ),
  ).toEqual([]);
});
it('任务统计按状态分布，跨日课程之外的日程只计选定当天；重叠分别累计', () => {
  let db = saveRecord(emptyDatabase(), 'task', { title: '甲' }).db;
  db = saveRecord(db, 'task', { title: '乙', status: 'done' }).db;
  expect(taskDistribution(db.tasks).map(r => r.value)).toEqual([1, 1]);
  const a = saveRecord(db, 'event', {
    title: '跨日',
    category: '学习',
    start: '2026-10-09T23:00',
    end: '2026-10-10T01:30',
  });
  const b = saveRecord(a.db, 'event', {
    title: '重叠',
    category: '学习',
    start: '2026-10-10T01:00',
    end: '2026-10-10T02:00',
  });
  expect(eventMinutes(a.record as (typeof b.db.events)[number], '2026-10-09')).toBe(60);
  expect(calendarDistribution(b.db.events, '2026-10-10')[0].value).toBe(150);
  expect(calendarDistribution(b.db.events, '2026-10-11')).toEqual([]);
});
function tutoringFixture() {
  const p = saveProject(emptyDatabase(), {
    title: '合成辅导',
    student: '测试同学',
    organization: '研学长',
    category: '保研辅导',
    billingMode: 'hourly',
    hourlyRateCents: 20000,
  });
  const s = saveSession(p.db, {
    projectId: p.record.id,
    title: '补录课时',
    kind: 'lesson',
    start: null,
    end: null,
    due: '2026-10-05',
    status: 'done',
    actualMinutes: 150,
    expectedCents: 50000,
  });
  const planned = saveSession(s.db, {
    projectId: p.record.id,
    title: '待上课',
    kind: 'lesson',
    start: '2026-10-10T09:00',
    end: '2026-10-10T11:00',
    actualMinutes: 120,
  });
  return { db: planned.db, sessionId: s.record.id, projectId: p.record.id };
}
it('课时按完成日期及实际分钟，仅计课程，待办和节点不掺入；按来源/类型切换', () => {
  const f = tutoringFixture(),
    db = saveSession(f.db, {
      projectId: f.projectId,
      title: '交付节点',
      kind: 'milestone',
      due: '2026-10-05',
      status: 'done',
      actualMinutes: 999,
      expectedCents: 10000,
    }).db;
  expect(tutoringHours(db, '2026-10-01', '2026-10-31', 'source')).toEqual([
    { id: '研学长', label: '研学长', value: 150, count: 1 },
  ]);
  expect(tutoringHours(db, '2026-10-05', '2026-10-05', 'category')[0].label).toBe('保研辅导');
  expect(tutoringHours(db, '2026-10-06', '2026-10-31', 'source')).toEqual([]);
  expect(tutoringHours(db, '2026-10-01', '2026-10-31', 'source', 'other')).toEqual([]);
});
it('收入用真实到账日期和关联账目只计一次，部分到账、修改及关闭记账口径一致', () => {
  const f = tutoringFixture();
  expect(incomeDistribution(f.db, '2026-10-01', '2026-10-31', 'source')).toEqual([]);
  const first = receivePayment(f.db, {
    sessionId: f.sessionId,
    amountCents: 20000,
    date: '2026-10-08',
  });
  const second = receivePayment(first.db, {
    sessionId: f.sessionId,
    amountCents: 10000,
    date: '2026-10-09',
  });
  const db = saveRecord(second.db, 'transaction', {
    title: '工资',
    category: '工资',
    kind: 'income',
    amountCents: 600000,
    date: '2026-10-09',
  }).db;
  expect(
    incomeDistribution(db, '2026-10-01', '2026-10-31', 'source').reduce((n, r) => n + r.value, 0),
  ).toBe(630000);
  expect(incomeDistribution(db, '2026-10-01', '2026-10-31', 'source', false)).toEqual([
    { id: '研学长', label: '研学长', value: 30000, count: 2 },
  ]);
  const corrected = updatePayment(db, first.record.id, {
    amountCents: 18000,
    date: '2026-11-01',
  }).db;
  expect(
    incomeDistribution(corrected, '2026-10-01', '2026-10-31', 'category', false)[0].value,
  ).toBe(10000);
});
