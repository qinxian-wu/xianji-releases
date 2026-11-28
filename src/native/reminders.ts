import { syncFocus } from '../features/focus/focusNative';
import { allModules, loadModules } from '../domain/modules';
import type { Modules } from '../domain/modules';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { Database } from '../domain/domain';
import { localDay, offsetDay } from '../domain/domain';
export const remindersAvailable = () => Capacitor.getPlatform() === 'android';
export type CalendarCardMode = 'off' | 'today' | 'always';
export type TaskCardMode = 'off' | 'today';
export type ReminderStatus = {
  granted: boolean;
  enabled: boolean;
  cardsGranted?: boolean;
  calendarMode?: CalendarCardMode;
  taskCardsGranted?: boolean;
  taskMode?: TaskCardMode;
};
export const Reminders = registerPlugin<{
  getStatus(): Promise<ReminderStatus>;
  enable(): Promise<ReminderStatus>;
  disable(): Promise<ReminderStatus>;
  openSettings(): Promise<void>;
  calendarMode(options: { mode: CalendarCardMode }): Promise<ReminderStatus>;
  restoreCalendarCard(): Promise<ReminderStatus>;
  taskMode(options: { mode: TaskCardMode }): Promise<ReminderStatus>;
  restoreTaskCard(): Promise<ReminderStatus>;
  takeCalendarOpen(): Promise<{ day: string | null }>;
  clearCalendarOpen(options: { day: string }): Promise<void>;
  takeTaskOpen(): Promise<{ day: string | null }>;
  clearTaskOpen(options: { day: string }): Promise<void>;
  addListener(
    event: 'calendarOpen' | 'taskOpen',
    listener: () => void,
  ): Promise<PluginListenerHandle>;
  sync(options: {
    items: { id: string; title: string; at: string; kind: string }[];
    cards: { id: string; title: string; start: string; end: string }[];
    tasks: { id: string; title: string; due: string; priority: 'normal' | 'high' }[];
  }): Promise<void>;
}>('Reminders');
export function reminderItems(db: Database, modules: Modules = allModules) {
  return [
    ...db.tasks
      .filter(task => modules.tasks && task.status === 'todo')
      .map(task => ({ ...task, kind: 'task' })),
    ...db.events.filter(() => modules.calendar).map(event => ({ ...event, kind: 'event' })),
    ...db.tutoring.sessions
      .filter(item => modules.tutoring && item.status === 'planned')
      .map(item => ({ ...item, kind: 'tutoring' })),
  ]
    .filter(item => item.reminderAt)
    .map(item => ({ id: item.id, title: item.title, at: item.reminderAt!, kind: item.kind }));
}
/**
 * `fromDay` limits the projection to records the native cards can still show (events that
 * have not ended, tasks due on or after that day). Sync passes yesterday, leaving a day of
 * margin for time-zone changes; native code ignores older rows anyway.
 */
export function calendarCardItems(db: Database, modules: Modules = allModules, fromDay?: string) {
  return modules.calendar
    ? db.events
        .filter(event => !fromDay || event.end >= `${fromDay}T00:00`)
        .map(({ id, title, start, end }) => ({ id, title, start, end }))
    : [];
}
// Retain future dates so Android can switch to tomorrow's tasks without opening the app.
export function taskCardItems(db: Database, modules: Modules = allModules, fromDay?: string) {
  return modules.tasks
    ? db.tasks.flatMap(({ id, title, due, priority, status }) =>
        status === 'todo' && due && (!fromDay || due >= fromDay)
          ? [{ id, title, due, priority }]
          : [],
      )
    : [];
}
export async function syncReminders(db: Database, modules?: Modules) {
  if (remindersAvailable()) {
    const enabled = modules ?? (await loadModules());
    const fromDay = offsetDay(localDay(), -1);
    const outcomes = await Promise.allSettled([
      Reminders.sync({
        items: reminderItems(db, enabled),
        cards: calendarCardItems(db, enabled, fromDay),
        tasks: taskCardItems(db, enabled, fromDay),
      }),
      syncFocus(db, enabled),
    ]);
    const failed = outcomes.find(r => r.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }
}
