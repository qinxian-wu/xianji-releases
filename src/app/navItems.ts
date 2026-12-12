import { Preferences } from '@capacitor/preferences';
import { z } from 'zod';
import {
  BookOpen,
  CalendarDays,
  Dumbbell,
  House,
  ListTodo,
  Wallet,
  Leaf,
  NotebookPen,
} from 'lucide-react';
import type { Tab } from './NavigationContext';
import type { ModuleId } from '../domain/modules';
import { moduleIds } from '../domain/modules';

export const navIcons: Record<Tab, typeof House> = {
  today: House,
  tasks: ListTodo,
  calendar: CalendarDays,
  ledger: Wallet,
  tutoring: BookOpen,
  fitness: Dumbbell,
  rhythm: Leaf,
  diary: NotebookPen,
};

/** Bottom bar keeps at most six slots; beyond that the last slot becomes 「更多」. */
export const MAX_NAV_SLOTS = 6;
export const MAX_PINNED_TABS = MAX_NAV_SLOTS - 2;

export function navLayout(enabled: ModuleId[], pinned: ModuleId[] = []) {
  const enabledSet = new Set(enabled);
  const uniquePinned = [...new Set(pinned)].filter(id => enabledSet.has(id));
  const modules = [
    ...uniquePinned,
    ...moduleIds.filter(id => enabledSet.has(id) && !uniquePinned.includes(id)),
  ];
  if (modules.length + 1 <= MAX_NAV_SLOTS)
    return { visible: ['today', ...modules] as Tab[], overflow: [] as Tab[] };
  const keep = MAX_NAV_SLOTS - 2;
  return {
    visible: ['today', ...modules.slice(0, keep)] as Tab[],
    overflow: modules.slice(keep) as Tab[],
  };
}

const navPinsKey = 'daylist.navPins.v1';
const navPinsSchema = z.preprocess(
  value => (Array.isArray(value) ? value.filter(id => id !== 'focus') : value),
  z.array(z.enum(moduleIds)).max(moduleIds.length),
);

export async function loadNavPins(): Promise<ModuleId[]> {
  const { value } = await Preferences.get({ key: navPinsKey });
  if (value === null) return [];
  return [...new Set(navPinsSchema.parse(JSON.parse(value)))].slice(0, MAX_PINNED_TABS);
}

export async function persistNavPins(pins: ModuleId[]) {
  const unique = [...new Set(navPinsSchema.parse(pins))].slice(0, MAX_PINNED_TABS);
  await Preferences.set({ key: navPinsKey, value: JSON.stringify(unique) });
  return unique;
}
