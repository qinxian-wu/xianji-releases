import { expect, it, vi } from 'vitest';
import { databaseSchema, emptyDatabase, saveRecord } from '../domain/domain';
import { prepareCommit } from './commit';
import { createFocus } from '../domain/wellness';
it('提交入口先校验、保留旧库，成功才生成可撤销操作', () => {
  const before = emptyDatabase();
  const next = saveRecord(before, 'task', { title: '手动记录', category: '工作' }).db;
  const prepared = prepareCommit(before, next, '新增任务');
  expect(prepared.operationIds).toHaveLength(1);
  expect(before.tasks).toHaveLength(0);
  expect(prepared.db.tasks[0].title).toBe('手动记录');
  expect(() =>
    prepareCommit(before, { ...next, tasks: [next.tasks[0], next.tasks[0]] }, '重复编号'),
  ).toThrow();
});
it('同一历史专注备份不因读取时钟改变是否合法', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-10-12T01:00:00Z'));
    const db = createFocus(emptyDatabase(), {
      title: '历史专注',
      category: emptyDatabase().focusCategories[0],
      durationMinutes: 25,
    }).db;
    const raw = JSON.stringify(db);
    const first = databaseSchema.parse(JSON.parse(raw));
    vi.setSystemTime(new Date('2026-10-20T01:00:00Z'));
    expect(databaseSchema.parse(JSON.parse(raw))).toEqual(first);
  } finally {
    vi.useRealTimers();
  }
});
