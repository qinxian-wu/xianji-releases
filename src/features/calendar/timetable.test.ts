import { expect, it } from 'vitest';
import { emptyDatabase, saveRecord } from '../../domain/domain';
import { saveProject, saveSession } from '../../domain/tutoring';
import {
  buildTimetable,
  gridEnd,
  hourStarts,
  itemsInCell,
  timetableDestination,
  visibleSpan,
} from './timetable';

const day = '2026-12-31';
const record = (start: string, end: string, category = '生活') => ({
  start: day + 'T' + start,
  end: day + 'T' + end,
  title: '样例',
  category,
});

it('跨年周从周一开始，九点到二十三点有十四个小时格', () => {
  const week = buildTimetable(emptyDatabase(), '2027-01-03', '', false);
  expect([week.start, week.end, week.days.length]).toEqual(['2026-12-28', '2027-01-03', 7]);
  expect(hourStarts).toEqual(Array.from({ length: 14 }, (_, i) => (i + 9) * 60));
  expect(gridEnd).toBe(1380);
  expect(visibleSpan(record('07:00', '09:00'), day)).toBeNull();
  expect(visibleSpan(record('23:00', '23:30'), day)).toBeNull();
  expect(visibleSpan(record('09:30', '10:07'), day)).toEqual({ start: 570, end: 607 });
});

it('跨夜分段，表内跨日记录只计一项且原始时间不变', () => {
  const input = { ...record('22:30', '23:30'), end: '2027-01-01T09:15' };
  const db = saveRecord(emptyDatabase(), 'event', input).db;
  const week = buildTimetable(db, day, '', false);
  expect(week.count).toBe(1);
  expect(week.days[3].blocks[0]).toMatchObject({ start: 1350, end: 1380 });
  expect(week.days[4].blocks[0]).toMatchObject({ start: 540, end: 555 });
  expect(db.events[0]).toMatchObject(input);
});

it('重叠安排可逐条打开，紧邻的短日程仍可从所在小时进入', () => {
  const db = [record('10:30', '11:25'), record('09:30', '10:45'), record('11:25', '11:26')].reduce(
    (current, event) => saveRecord(current, 'event', event).db,
    emptyDatabase(),
  );
  const blocks = buildTimetable(db, day, '', false).days[3].blocks;
  expect(blocks.map(b => [b.start, b.end, b.items.length])).toEqual([
    [570, 685, 2],
    [685, 686, 1],
  ]);
  expect(itemsInCell(blocks, 600)).toHaveLength(2);
  expect(itemsInCell(blocks, 660).at(-1)?.record.end).toBe(day + 'T11:26');
  expect(itemsInCell(blocks, 720)).toEqual([]);
});

it('分类筛选仅影响日程，辅导只计入启用、未取消且有起止的课时', () => {
  const project = saveProject(saveRecord(emptyDatabase(), 'event', record('10:00', '11:00')).db, {
    title: '课程',
    category: '课程辅导',
    student: '示例',
    billingMode: 'manual',
  });
  const course = {
    title: '课程',
    projectId: project.record.id,
    kind: 'lesson',
    start: day + 'T18:00',
    end: day + 'T19:00',
  };
  const db = saveSession(saveSession(project.db, course).db, { ...course, status: 'cancelled' }).db;
  expect(buildTimetable(db, day, '', true).count).toBe(2);
  expect(buildTimetable(db, day, '工作', true).days[3].blocks[0].items[0].kind).toBe('lesson');
  expect(buildTimetable(db, day, '工作', false).count).toBe(0);
});

it('改到整晚后转列表，次日仍占格时进入次日，保留匹配的分类', () => {
  const event = record('23:00', '23:45');
  expect(timetableDestination(event, day, '学习')).toEqual({ day, category: '', mode: 'list' });
  expect(timetableDestination({ ...event, end: '2027-01-01T09:01' }, day, '生活')).toEqual({
    day: '2027-01-01',
    category: '生活',
    mode: 'week',
  });
});
