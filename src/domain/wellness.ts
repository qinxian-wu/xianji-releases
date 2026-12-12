import { exerciseCatalogInput } from './wellnessSchema';
import { databaseSchema, newId } from './domain';
import type { Database } from './domain';
import { workoutInput } from './wellnessSchema';
import type { FocusSession } from './wellnessSchema';

export function saveWorkout(db: Database, input: unknown, id?: string) {
  const parsed = workoutInput.parse(input),
    old = id ? db.workouts.find(r => r.id === id) : undefined;
  if (id && !old) throw Error('训练记录不存在，请重新查询');
  const now = new Date().toISOString(),
    record = {
      ...parsed,
      id: old?.id ?? newId(),
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
    };
  return {
    record,
    db: databaseSchema.parse({
      ...db,
      workouts: old ? db.workouts.map(r => (r.id === id ? record : r)) : [...db.workouts, record],
    }),
  };
}
// Validation stays available for historical imports and undo. No timer runs from these fields.
const focusEnd = (s: FocusSession) => Date.parse(s.segments[s.segments.length - 1].end);
function focusStatus(s: FocusSession, now = Date.now()) {
  return s.status === 'active'
    ? now < Date.parse(s.segments[0].start)
      ? 'scheduled'
      : now >= focusEnd(s)
        ? 'done'
        : 'active'
    : s.status;
}
/** Validate a write at its commit time; reading a historic backup stays clock-independent. */
export function assertFocusAvailability(db: Database, now = Date.now()) {
  if (
    db.focusSessions.filter(row =>
      ['active', 'scheduled', 'paused'].includes(focusStatus(row, now)),
    ).length > 1
  )
    throw Error('只能有一项进行中、暂停或预约的专注');
}
export function saveExerciseCatalog(db: Database, input: unknown, id?: string) {
  const value = exerciseCatalogInput.parse(input);
  if (id && !db.exerciseCatalog.some(e => e.id === id)) throw Error('运动项目不存在，请重新查询');
  if (
    db.exerciseCatalog.some(
      e => e.id !== id && e.name.toLocaleLowerCase() === value.name.toLocaleLowerCase(),
    )
  )
    throw Error('我的运动中已有同名项目，请编辑原项目');
  const record = { ...value, id: id ?? newId() };
  return {
    db: databaseSchema.parse({
      ...db,
      exerciseCatalog: id
        ? db.exerciseCatalog.map(e => (e.id === id ? record : e))
        : [...db.exerciseCatalog, record],
    }),
    record,
  };
}
