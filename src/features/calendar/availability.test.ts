import { it, expect } from 'vitest';
import { busySpans, freeSpans, draftEvent, hhmm, minutes } from './availability';
import { emptyDatabase, saveRecord, schemas } from '../../domain/domain';
import { saveProject, saveSession } from '../../domain/tutoring';
const day = '2026-12-31',
  now = '2026-12-30T21:05';
const calendar = (pairs: string[][]) =>
  pairs.reduce(
    (db, [start, end]) => saveRecord(db, 'event', { title: '预约', start, end }).db,
    emptyDatabase(),
  );
it('跨夜只占当天时间，零点结束的前一日安排不占用', () => {
  const db = calendar([
    ['2026-12-30T23:15', day + 'T00:00'],
    ['2026-12-30T23:40', day + 'T08:30'],
    [day + 'T21:55', '2027-01-01T08:00'],
  ]);
  const busy = busySpans(db, day, false);
  expect(busy).toEqual([
    { start: 0, end: 510 },
    { start: 1315, end: 1440 },
  ]);
  expect(freeSpans(busy, day, now)).toEqual([{ start: 510, end: 1315 }]);
});
it('交叠、包含、紧靠的日程合并，不重复累计', () => {
  const busy = busySpans(
    calendar(
      [
        ['11:00', '12:00'],
        ['09:00', '10:15'],
        ['09:30', '10:00'],
        ['10:15', '11:30'],
      ].map(pair => pair.map(t => day + 'T' + t)),
    ),
    day,
    false,
  );
  expect(busy).toEqual([{ start: 540, end: 720 }]);
  expect(freeSpans(busy, day, now, '08:45', '12:30')).toEqual([
    { start: 525, end: 540 },
    { start: 720, end: 750 },
  ]);
});
it('辅导启用时计入有时间课时，取消和关闭的课时不占用', () => {
  const p = saveProject(emptyDatabase(), {
    title: '合成课程',
    category: '课程辅导',
    student: '示例',
    billingMode: 'manual',
  });
  const input = {
    title: '第一课',
    projectId: p.record.id,
    kind: 'lesson',
    start: day + 'T12:00',
    end: day + 'T13:30',
  };
  const db = saveSession(p.db, input).db;
  expect(busySpans(db, day, true)).toEqual([{ start: 720, end: 810 }]);
  expect(busySpans(db, day, false)).toEqual([]);
  expect(busySpans(saveSession(p.db, { ...input, status: 'cancelled' }).db, day, true)).toEqual([]);
});
it('本日取下个五分钟，不建议刚刚过去的时间', () => {
  expect(freeSpans([], day, day + 'T08:55', '08:00', '09:30')).toEqual([{ start: 540, end: 570 }]);
  expect(freeSpans([], day, day + 'T21:58')).toEqual([]);
  expect(freeSpans([], day, '2027-01-01T00:00')).toEqual([]);
});
it('整天排满、区间反向、空输入无空档', () => {
  expect(freeSpans([{ start: 0, end: 1440 }], day, now)).toEqual([]);
  expect(freeSpans([], day, now, '20:00', '10:00')).toEqual([]);
  expect(freeSpans([], day, now, '', '10:00')).toEqual([]);
});
it('单段时间预填任务名称、分类和关联，不带入备注、提醒或重复规则', () => {
  const task = saveRecord(emptyDatabase(), 'task', {
    title: '阅读',
    category: '学习',
    note: '内容保留',
  }).db.tasks[0];
  const draft = draftEvent(day, minutes('13:07'), 30, task);
  expect(draft).toEqual({
    taskId: task.id,
    category: task.category,
    title: task.title,
    start: day + 'T13:07',
    end: day + 'T13:37',
  });
  expect(schemas.event.safeParse(draft).success).toBe(true);
  expect(draftEvent(day, 540, 90)).toEqual({ start: day + 'T09:00', end: day + 'T10:30' });
});
it('一天内每分钟的格式化及解析可逆', () => {
  for (let i = 0; i < 1440; i++) expect(minutes(hhmm(i))).toBe(i);
});
it('合并后的全天忙闲片段严格互补，不受输入排列顺序影响', () => {
  const pairs = Array.from({ length: 36 }, (_, i) => {
    const m = (i * 101 + 13) % 1320;
    return [m, m + 17 + (i % 7)];
  });
  const db = calendar(pairs.map(p => p.map(m => day + 'T' + hhmm(m))));
  const busy = busySpans(db, day, false),
    free = freeSpans(busy, day, now, '00:00', '23:59');
  for (let i = 0; i < 1439; i++) {
    const expected = pairs.some(([a, b]) => a <= i && b > i);
    const contains = ({ start, end }: { start: number; end: number }) => start <= i && end > i;
    expect(busy.filter(contains).length).toBe(Number(expected));
    expect(free.filter(contains).length).toBe(Number(!expected));
  }
});
