import {
  BookOpen,
  CalendarDays,
  Dumbbell,
  House,
  ListTodo,
  Timer,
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
  focus: Timer,
  rhythm: Leaf,
  diary: NotebookPen,
};

/** Bottom bar keeps at most six slots; beyond that the last slot becomes 「更多」. */
export const MAX_NAV_SLOTS = 6;

export function navLayout(enabled: ModuleId[]) {
  const modules = moduleIds.filter(id => enabled.includes(id));
  if (modules.length + 1 <= MAX_NAV_SLOTS)
    return { visible: ['today', ...modules] as Tab[], overflow: [] as Tab[] };
  const keep = MAX_NAV_SLOTS - 2;
  return {
    visible: ['today', ...modules.slice(0, keep)] as Tab[],
    overflow: modules.slice(keep) as Tab[],
  };
}
