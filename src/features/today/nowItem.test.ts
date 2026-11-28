import { expect, it } from 'vitest';
import { emptyDatabase, saveRecord } from '../../domain/domain';
import { defaultModules } from '../../domain/modules';
import { saveProject, saveSession } from '../../domain/tutoring';
import { durationText, localMinute, nowItem } from './nowItem';

const allOn = {
  ...defaultModules,
  tasks: true,
  calendar: true,
  ledger: true,
  tutoring: true,
};

const withEvent = (db = emptyDatabase(), title: string, start: string, end: string) =>
  saveRecord(db, 'event', { title, category: '工作', start, end }).db;

it('进行中的日程优先于即将开始的日程和逾期任务', () => {
  let db = withEvent(undefined, '组会', '2026-10-13T14:00', '2026-10-13T15:30');
  db = withEvent(db, '晚课', '2026-10-13T15:00', '2026-10-13T16:00');
  db = saveRecord(db, 'task', { title: '逾期报告', due: '2026-10-10' }).db;
  const item = nowItem(db, allOn, '2026-10-13T14:20');
  expect(item).toMatchObject({ kind: 'event', phase: 'ongoing', title: '组会', minutes: 70 });
});

it('两小时内开始的安排显示倒计时，超过两小时不提前打扰', () => {
  const db = withEvent(undefined, '面试', '2026-10-13T16:00', '2026-10-13T17:00');
  expect(nowItem(db, allOn, '2026-10-13T14:30')).toMatchObject({
    phase: 'soon',
    title: '面试',
    minutes: 90,
  });
  expect(nowItem(db, allOn, '2026-10-13T13:59')).toBeNull();
});

it('没有临近安排时提示逾期任务数量，已完成和无截止的任务不算', () => {
  let db = saveRecord(emptyDatabase(), 'task', { title: '更早', due: '2026-10-01' }).db;
  db = saveRecord(db, 'task', { title: '较晚', due: '2026-10-11' }).db;
  db = saveRecord(db, 'task', { title: '已完成', due: '2026-10-01', status: 'done' }).db;
  db = saveRecord(db, 'task', { title: '今天到期', due: '2026-10-13' }).db;
  db = saveRecord(db, 'task', { title: '无截止' }).db;
  expect(nowItem(db, allOn, '2026-10-13T09:00')).toEqual({
    kind: 'overdue',
    count: 2,
    title: '更早',
  });
});

it('关闭的模块不参与，取消或已完成的课时不显示', () => {
  let db = withEvent(undefined, '组会', '2026-10-13T14:00', '2026-10-13T15:30');
  db = saveRecord(db, 'task', { title: '逾期', due: '2026-10-01' }).db;
  expect(nowItem(db, { ...allOn, calendar: false, tasks: false }, '2026-10-13T14:20')).toBeNull();

  const project = saveProject(emptyDatabase(), {
    title: '数学',
    student: '小林',
    category: '课程辅导',
    billingMode: 'manual',
  });
  const lesson = {
    projectId: project.record.id,
    title: '函数复习',
    kind: 'lesson',
    start: '2026-10-13T19:00',
    end: '2026-10-13T20:00',
  };
  const planned = saveSession(project.db, lesson).db;
  expect(nowItem(planned, allOn, '2026-10-13T18:30')).toMatchObject({
    kind: 'lesson',
    phase: 'soon',
    detail: '辅导 · 小林',
  });
  expect(nowItem(planned, { ...allOn, tutoring: false }, '2026-10-13T18:30')).toBeNull();
  const cancelled = saveSession(project.db, { ...lesson, status: 'cancelled' }).db;
  expect(nowItem(cancelled, allOn, '2026-10-13T18:30')).toBeNull();
});

it('分钟格式与本地时间文本', () => {
  expect(durationText(45)).toBe('45 分钟');
  expect(durationText(60)).toBe('1 小时');
  expect(durationText(135)).toBe('2 小时 15 分钟');
  expect(localMinute(new Date(2026, 0, 5, 7, 3))).toBe('2026-01-05T07:03');
});
