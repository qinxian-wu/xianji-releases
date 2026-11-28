import type { Database } from '../../domain/domain';
import type { Modules } from '../../domain/modules';
import { categoryLabels } from '../../domain/rhythmTemplates';

/** The single thing Today puts first: what is happening now, what starts soon, or what slipped. */
export type NowItem =
  | {
      kind: 'event' | 'lesson' | 'rhythm';
      phase: 'ongoing' | 'soon';
      id: string;
      title: string;
      start: string;
      end: string;
      /** Minutes until the start (soon) or until the end (ongoing), rounded up. */
      minutes: number;
      detail: string;
    }
  | { kind: 'overdue'; count: number; title: string };

/** Upcoming items are only promoted when they start within this window. */
export const NOW_HORIZON_MINUTES = 120;

const minutesBetween = (from: string, to: string) =>
  Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / 60000);

/**
 * `now` is a local `YYYY-MM-DDTHH:mm` string, the same form events and lessons store.
 * Only enabled modules contribute; cancelled or finished lessons never do.
 */
export function nowItem(db: Database, modules: Modules, now: string): NowItem | null {
  const today = now.slice(0, 10);
  const horizon = new Date(new Date(now).getTime() + NOW_HORIZON_MINUTES * 60000);
  const candidates: Extract<NowItem, { kind: 'event' | 'lesson' | 'rhythm' }>[] = [];
  const consider = (
    kind: 'event' | 'lesson' | 'rhythm',
    id: string,
    title: string,
    start: string,
    end: string,
    detail: string,
  ) => {
    if (start <= now && end > now)
      candidates.push({
        kind,
        phase: 'ongoing',
        id,
        title,
        start,
        end,
        minutes: minutesBetween(now, end),
        detail,
      });
    else if (start > now && new Date(start) <= horizon)
      candidates.push({
        kind,
        phase: 'soon',
        id,
        title,
        start,
        end,
        minutes: minutesBetween(now, start),
        detail,
      });
  };
  if (modules.calendar)
    for (const event of db.events)
      consider('event', event.id, event.title, event.start, event.end, event.category);
  if (modules.tutoring)
    for (const lesson of db.tutoring.sessions)
      if (lesson.status === 'planned' && lesson.start && lesson.end) {
        const project = db.tutoring.projects.find(p => p.id === lesson.projectId);
        consider(
          'lesson',
          lesson.id,
          lesson.title,
          lesson.start,
          lesson.end,
          project ? `辅导 · ${project.student}` : '辅导',
        );
      }
  if (modules.rhythm && db.rhythm) {
    const plan = db.rhythm.days.find(d => d.date === today);
    if (plan) {
      for (const block of plan.blocks) {
        if (!block.done) {
          consider(
            'rhythm',
            block.id,
            block.title,
            `${today}T${block.start}`,
            `${today}T${block.end}`,
            categoryLabels[block.category],
          );
        }
      }
    }
  }
  const rank = (kind: NowItem['kind']) => (kind === 'rhythm' ? 1 : 0);
  const ongoing = candidates
    .filter(item => item.phase === 'ongoing')
    .sort((a, b) => rank(a.kind) - rank(b.kind) || a.end.localeCompare(b.end));
  if (ongoing.length) return ongoing[0];
  const soon = candidates
    .filter(item => item.phase === 'soon')
    .sort((a, b) => rank(a.kind) - rank(b.kind) || a.start.localeCompare(b.start));
  if (soon.length) return soon[0];
  if (modules.tasks) {
    const overdue = db.tasks
      .filter(task => task.status === 'todo' && !!task.due && task.due < today)
      .sort((a, b) => a.due!.localeCompare(b.due!));
    if (overdue.length) return { kind: 'overdue', count: overdue.length, title: overdue[0].title };
  }
  return null;
}

export function localMinute(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function durationText(minutes: number) {
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
}
