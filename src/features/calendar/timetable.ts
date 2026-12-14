import { offsetDay } from '../../domain/domain';
import type { Database, Event } from '../../domain/domain';
import { ledgerRange } from '../../domain/ledger';
import { hhmm, isTimedLesson, minutes } from './availability';
import type { Span, TimedLesson } from './availability';

export const gridStart = 9 * 60;
export const gridEnd = 23 * 60;
export const hourStarts = Array.from(
  { length: (gridEnd - gridStart) / 60 },
  (_, i) => gridStart + i * 60,
);

export type TimetableItem =
  | { kind: 'event'; record: Event }
  | { kind: 'lesson'; record: TimedLesson };
export type TimetableBlock = Span & { items: TimetableItem[] };
export type TimetableDay = { day: string; blocks: TimetableBlock[] };

/** Clip only the drawing. Keep the actual dates and times on the original record. */
export function visibleSpan(record: Pick<Event, 'start' | 'end'>, day: string): Span | null {
  const from = day + 'T' + hhmm(gridStart);
  const to = day + 'T' + hhmm(gridEnd);
  if (record.end <= from || record.start >= to) return null;
  return {
    start: record.start <= from ? gridStart : minutes(record.start.slice(11)),
    end: record.end >= to ? gridEnd : minutes(record.end.slice(11)),
  };
}

/** Stay on a visible occurrence, or reveal a night-only edit in the full list. */
export function timetableDestination(
  record: Pick<Event, 'start' | 'end' | 'category'>,
  selectedDay: string,
  category: string,
) {
  const start = record.start.slice(0, 10);
  const visible = [selectedDay, start, offsetDay(start, 1)].find(day => visibleSpan(record, day));
  return {
    day: visible ?? start,
    mode: visible ? ('week' as const) : ('list' as const),
    category: record.category === category ? category : '',
  };
}

export function buildTimetable(
  db: Database,
  selectedDay: string,
  category: string,
  tutoring: boolean,
) {
  const { start, end } = ledgerRange(selectedDay, 'week');
  const days: TimetableDay[] = Array.from({ length: 7 }, (_, i) => ({
    day: offsetDay(start, i),
    blocks: [],
  }));
  const lower = start + 'T' + hhmm(gridStart);
  const upper = end + 'T' + hhmm(gridEnd);
  const items: TimetableItem[] = [];
  for (const record of db.events) {
    if ((!category || record.category === category) && record.start < upper && record.end > lower)
      items.push({ kind: 'event', record });
  }
  // Like the daily list, event categories do not hide tutoring appointments.
  if (tutoring) {
    for (const record of db.tutoring.sessions) {
      if (isTimedLesson(record) && record.start < upper && record.end > lower)
        items.push({ kind: 'lesson', record });
    }
  }

  let count = 0;
  items.sort(
    (a, b) =>
      a.record.start.localeCompare(b.record.start) || a.record.end.localeCompare(b.record.end),
  );
  for (const item of items) {
    let visible = false;
    for (const { day, blocks } of days) {
      const span = visibleSpan(item.record, day);
      if (!span) continue;
      visible = true;
      // Overlapping records share a touch target. Adjacent appointments stay separate.
      const previous = blocks.at(-1);
      if (previous && span.start < previous.end) {
        previous.end = Math.max(previous.end, span.end);
        previous.items.push(item);
      } else {
        blocks.push({ ...span, items: [item] });
      }
    }
    if (visible) count++;
  }
  return { start, end, days, count };
}

/** A whole hour is tappable even when an appointment lasts just a minute. */
export function itemsInCell(blocks: TimetableBlock[], hour: number) {
  return blocks
    .filter(block => block.start < hour + 60 && block.end > hour)
    .flatMap(block => block.items);
}
