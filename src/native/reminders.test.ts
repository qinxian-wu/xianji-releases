import { expect, it } from 'vitest';
import { emptyDatabase, recordInput, saveRecord } from '../domain/domain';
import { allModules } from '../domain/modules';
import { calendarCardItems, taskCardItems, reminderItems } from './reminders';

it('任务卡只传有截止日的未完成任务，保留未来日期供系统跨天调度且不暴露备注', () => {
  let db = emptyDatabase();
  for (const record of [
    { title: '当天', due: '2026-12-31', note: '私密备注', priority: 'high' },
    { title: '跨年', due: '2027-01-01' },
    { title: '已过期', due: '2026-12-30' },
    { title: '已经完成', due: '2026-12-31', status: 'done' },
    { title: '没有截止日', reminderAt: '2026-12-31T09:00' },
  ])
    db = saveRecord(db, 'task', record).db;
  const items = taskCardItems(db);
  expect(items.map(row => row.title)).toEqual(['当天', '跨年', '已过期']);
  expect(Object.keys(items[0]).sort()).toEqual(['due', 'id', 'priority', 'title']);
  expect(JSON.stringify(items)).not.toContain('私密备注');
  expect(reminderItems(db).map(row => row.title)).toEqual(['没有截止日']);
});

it('完成、恢复与关闭任务模块同步卡片投影，不删除业务记录或牵连日程开关', () => {
  let db = saveRecord(emptyDatabase(), 'task', { title: '核对材料', due: '2026-10-11' }).db;
  const task = db.tasks[0];
  expect(taskCardItems(db, { ...allModules, calendar: false })).toHaveLength(1);
  expect(taskCardItems(db, { ...allModules, tasks: false })).toEqual([]);
  expect(db.tasks).toHaveLength(1);
  db = saveRecord(db, 'task', { ...recordInput(task), status: 'done' }, task.id).db;
  expect(taskCardItems(db)).toEqual([]);
  db = saveRecord(
    db,
    'task',
    { ...recordInput(task), status: 'todo', due: '2026-10-12' },
    task.id,
  ).db;
  expect(taskCardItems(db)[0].due).toBe('2026-10-12');
});

it('同步给通知卡的投影可按日期裁剪：已结束日程与更早截止的任务不再发送', () => {
  let db = emptyDatabase();
  db = saveRecord(db, 'event', {
    title: '上周会议',
    start: '2026-10-01T09:00',
    end: '2026-10-01T10:00',
  }).db;
  db = saveRecord(db, 'event', {
    title: '跨到今天的安排',
    start: '2026-10-10T22:00',
    end: '2026-10-11T08:00',
  }).db;
  db = saveRecord(db, 'task', { title: '旧截止', due: '2026-10-09' }).db;
  db = saveRecord(db, 'task', { title: '昨天截止', due: '2026-10-10' }).db;
  expect(calendarCardItems(db, allModules, '2026-10-10').map(row => row.title)).toEqual([
    '跨到今天的安排',
  ]);
  expect(taskCardItems(db, allModules, '2026-10-10').map(row => row.title)).toEqual(['昨天截止']);
  expect(calendarCardItems(db)).toHaveLength(2);
});
