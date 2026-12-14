import type { Database, Event, Task } from '../../domain/domain';
import { offsetDay } from '../../domain/domain';
import type { TutoringSession } from '../../domain/tutoringSchema';

export type EventDraft = Pick<Event, 'start' | 'end'> &
  Partial<Pick<Event, 'taskId' | 'title' | 'category'>>;
export type Span = { start: number; end: number };
export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const hhmm = (value: number) =>
  [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');

export type TimedLesson = TutoringSession & { start: string; end: string };
export function isTimedLesson(session: TutoringSession): session is TimedLesson {
  return session.status !== 'cancelled' && !!session.start && !!session.end;
}

export function lessonsOnDay(db: Database, day: string, enabled: boolean) {
  const tomorrow = offsetDay(day, 1) + 'T00:00';
  return enabled
    ? db.tutoring.sessions
        .filter(
          (s): s is TimedLesson => isTimedLesson(s) && s.start < tomorrow && s.end > day + 'T00:00',
        )
        .sort((a, b) => a.start.localeCompare(b.start))
    : [];
}

/** Intervals are half open, in local calendar minutes. Category filters are intentionally ignored. */
export function busySpans(db: Database, day: string, tutoring: boolean) {
  const lower = day + 'T00:00',
    upper = offsetDay(day, 1) + 'T00:00';
  const spans: Span[] = [];
  for (const { start, end } of [...db.events, ...lessonsOnDay(db, day, tutoring)]) {
    if (!start || !end || start >= upper || end <= lower) continue;
    spans.push({
      start: start < lower ? 0 : minutes(start.slice(11)),
      end: end >= upper ? 1440 : minutes(end.slice(11)),
    });
  }
  const merged: Span[] = [];
  for (const span of spans.sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push(span);
  }
  return merged;
}

export function freeSpans(busy: Span[], day: string, now: string, from = '08:00', until = '22:00') {
  const end = minutes(until);
  const today = now.slice(0, 10);
  if (day < today || !from || !until) return [];
  // Always suggest a future start. Leave existing non-round end times intact.
  let cursor = Math.max(
    minutes(from),
    day === today ? (Math.floor(minutes(now.slice(11)) / 5) + 1) * 5 : 0,
  );
  const gaps: Span[] = [];
  for (const span of busy) {
    if (cursor >= end || span.start >= end) break;
    if (span.start > cursor) gaps.push({ start: cursor, end: span.start });
    cursor = Math.max(cursor, span.end);
  }
  if (cursor < end) gaps.push({ start: cursor, end });
  return gaps;
}

export function draftEvent(day: string, start: number, length: number, task?: Task): EventDraft {
  return {
    start: day + 'T' + hhmm(start),
    end: day + 'T' + hhmm(start + length),
    ...(task ? { taskId: task.id, title: task.title, category: task.category } : {}),
  };
}
