import { describe, expect, it } from 'vitest';
import {
  databaseSchema,
  daySchema,
  emptyDatabase,
  eventsOnDay,
  parseYuan,
  saveRecord,
  conflictsFor,
} from './domain';

describe('账目与日期规则', () => {
  it('旧任务和日程缺少分类时可读，已有分类不被替换', () => {
    let db = saveRecord(emptyDatabase(), 'task', { title: '旧任务', category: '工作' }).db;
    db = saveRecord(db, 'event', {
      title: '旧日程',
      category: '运动',
      start: '2026-10-10T18:00',
      end: '2026-10-10T19:00',
    }).db;
    const legacy = JSON.parse(JSON.stringify(db));
    delete legacy.tasks[0].category;
    delete legacy.events[0].category;
    const migrated = databaseSchema.parse(legacy);
    expect(migrated.tasks[0].category).toBe('未分类');
    expect(migrated.events[0].category).toBe('未分类');
    expect(databaseSchema.parse(db).tasks[0].category).toBe('工作');
  });
  it('自定义分类会清理两端空白，拒绝空分类和过长分类', () => {
    expect(
      saveRecord(emptyDatabase(), 'task', { title: '报销', category: ' 项目报销 ' }).record
        .category,
    ).toBe('项目报销');
    for (const category of ['', ' ', '类'.repeat(31)])
      expect(() => saveRecord(emptyDatabase(), 'task', { title: '任务', category })).toThrow();
  });
  it('使用整数分保存金额，并拒绝超精度、负数、科学计数法', () => {
    expect(parseYuan('28.10')).toBe(2810);
    expect(parseYuan('0.01')).toBe(1);
    for (const amount of ['1.001', '-1', '0', '1e2', 'NaN', '9999999999'])
      expect(() => parseYuan(amount)).toThrow();
  });
  it('拒绝不存在的日期，允许闰日', () => {
    expect(daySchema.safeParse('2026-02-29').success).toBe(false);
    expect(daySchema.safeParse('2024-02-29').success).toBe(true);
    expect(daySchema.safeParse('2026-13-01').success).toBe(false);
  });
  it('拒绝反向日程、无效时间与不存在的关联任务', () => {
    for (const [start, end] of [
      ['2026-10-10T10:00', '2026-10-10T09:00'],
      ['2026-10-10T25:00', '2026-10-11T03:00'],
      ['2026-02-30T09:00', '2026-03-01T10:00'],
    ])
      expect(() => saveRecord(emptyDatabase(), 'event', { title: '会议', start, end })).toThrow();
    expect(() =>
      saveRecord(emptyDatabase(), 'event', {
        title: '会议',
        start: '2026-10-10T09:00',
        end: '2026-10-10T10:00',
        taskId: 'missing',
      }),
    ).toThrow();
  });
  it('跨午夜日程显示在涉及的两天，恰好衔接不算重叠', () => {
    let db = saveRecord(emptyDatabase(), 'event', {
      title: '夜间安排',
      start: '2026-10-10T23:30',
      end: '2026-10-11T00:30',
    }).db;
    db = saveRecord(db, 'event', {
      title: '接续',
      start: '2026-10-11T00:30',
      end: '2026-10-11T01:00',
    }).db;
    expect(eventsOnDay(db.events, '2026-10-10')).toHaveLength(1);
    expect(eventsOnDay(db.events, '2026-10-11')).toHaveLength(2);
    expect(conflictsFor(db.events, db.events[0])).toHaveLength(0);
  });
  it('备份校验拒绝重复 id、损坏金额和悬空任务关系', () => {
    const { db, record } = saveRecord(emptyDatabase(), 'task', { title: '任务' });
    expect(() => databaseSchema.parse({ ...db, tasks: [record, record] })).toThrow();
    expect(() =>
      saveRecord(emptyDatabase(), 'transaction', {
        title: '午餐',
        kind: 'expense',
        category: '餐饮',
        date: '2026-10-10',
        amountCents: 28.5,
      }),
    ).toThrow();
    expect(databaseSchema.parse(db)).toEqual(db);
  });
});
