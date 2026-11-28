import { cloneDatabase, databaseSchema, newId, saveRecord } from './domain';
import type { Database, Event } from './domain';
import { advanceOccurrence, shiftDateTime } from './recurrence';
import type { RepeatFrequency } from './recurrence';
export type EventRepeat = { frequency: RepeatFrequency; count: number };
export function createRepeatingEvents(
  db: Database,
  input: unknown,
  repeat?: EventRepeat,
): Database {
  if (!repeat) return saveRecord(db, 'event', input).db;
  if (!Number.isInteger(repeat.count) || repeat.count < 2 || repeat.count > 52)
    throw new Error('重复次数须为 2～52 次（包含首次）');
  const seriesId = newId();
  const saved = saveRecord(db, 'event', { ...(input as object), seriesId });
  const first = saved.record as Event;
  const next = cloneDatabase(db);
  next.categoryCatalog = saved.db.categoryCatalog;
  for (let index = 0; index < repeat.count; index++) {
    const day = advanceOccurrence(first.start.slice(0, 10), repeat.frequency, index);
    next.events.push({
      ...first,
      id: index === 0 ? first.id : newId(),
      start: shiftDateTime(first.start, first.start.slice(0, 10), day),
      end: shiftDateTime(first.end, first.start.slice(0, 10), day),
      reminderAt: first.reminderAt
        ? shiftDateTime(first.reminderAt, first.start.slice(0, 10), day)
        : null,
    });
  }
  return databaseSchema.parse(next);
}
