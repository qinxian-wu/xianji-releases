import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { taskView } from '../features/tasks/taskFilter';
import type { TasksView } from '../features/tasks/taskFilter';
import type { EventDraft } from '../features/calendar/availability';
import { localDay } from '../domain/domain';
import type { Database, RecordKind, RecordValue } from '../domain/domain';
import type { ModuleId } from '../domain/modules';
import type { LedgerPeriod } from '../domain/ledger';
import { useApp } from './AppContext';

export type Tab = 'today' | ModuleId;
export const tabLabels: Record<Tab, string> = {
  today: '今天',
  tasks: '任务',
  calendar: '日程',
  ledger: '记账',
  tutoring: '辅导',
  fitness: '健身',
  rhythm: '节律',
  diary: '日记',
};

export type Overlay =
  | { type: 'record'; kind: RecordKind; record?: RecordValue; prefill?: EventDraft }
  | { type: 'plan'; day: string; taskId?: string }
  | { type: 'quick' | 'settings' | 'assistant' | 'issues' | 'more' }
  | { type: 'import'; data: Database }
  | null;

export type CalendarView = { day: string; category: string; mode: 'list' | 'week' };
const initialCalendar = (): CalendarView => ({ day: localDay(), category: '', mode: 'week' });
export type LedgerView = {
  day: string;
  period: LedgerPeriod;
  category: string;
  kind: 'all' | 'income' | 'expense';
};
export type RhythmSection = 'overview' | 'week' | 'restore';
export type DiarySection = 'diary' | 'ideas';

type Navigation = {
  tab: Tab;
  setTab: (tab: Tab, calendarTarget?: CalendarView) => void;
  rhythmSection: RhythmSection;
  setRhythmSection: (section: RhythmSection) => void;
  diarySection: DiarySection;
  fragmentDraft: { current: string };
  setDiarySection: (section: DiarySection) => void;
  diaryQuickLaunch: 'idea' | null;
  setDiaryQuickLaunch: (launch: 'idea' | null) => void;
  overlay: Overlay;
  open: (overlay: Exclude<Overlay, null>) => void;
  close: () => void;
  tasks: TasksView;
  setTasks: (patch: Partial<TasksView>) => void;
  calendar: CalendarView;
  setCalendar: (patch: Partial<CalendarView>) => void;
  ledger: LedgerView;
  setLedger: (patch: Partial<LedgerView>) => void;
};

const NavigationContext = createContext<Navigation | null>(null);
export function useNavigation() {
  const value = useContext(NavigationContext);
  if (!value) throw Error('NavigationProvider missing');
  return value;
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const { modules, demo } = useApp();
  const [tab, setTabState] = useState<Tab>('today');
  const [rhythmSection, setRhythmSectionState] = useState<RhythmSection>('overview');
  const [diarySection, setDiarySectionState] = useState<DiarySection>('diary');
  const [diaryQuickLaunch, setDiaryQuickLaunchState] = useState<'idea' | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  // In-memory only. Switching to demo must never copy a private draft into it.
  const realDraft = useRef(''),
    demoDraft = useRef('');
  const fragmentDraft = demo ? demoDraft : realDraft;
  const [tasks, setTasksState] = useState<TasksView>(() => taskView());
  const [calendar, setCalendarState] = useState<CalendarView>(initialCalendar);
  const [ledger, setLedgerState] = useState<LedgerView>({
    day: localDay(),
    period: 'month',
    kind: 'all',
    category: '',
  });

  // A disabled module never stays on screen; its records are kept.
  useEffect(() => {
    if (tab !== 'today' && !modules[tab]) setTabState('today');
  }, [modules, tab]);
  // Entering or leaving the demo always starts from Today.
  useEffect(() => {
    setTabState('today');
    demoDraft.current = '';
    setTasksState(taskView());
    setCalendarState(initialCalendar());
    setLedgerState({ day: localDay(), period: 'month', kind: 'all', category: '' });
  }, [demo]);

  const setTab = useCallback((next: Tab, calendarTarget?: CalendarView) => {
    // Normal navigation opens the week. A notification may point to a night-only event.
    if (next === 'calendar') {
      setCalendarState(old => calendarTarget ?? { ...old, mode: 'week' });
    }
    setTabState(next);
  }, []);
  const setRhythmSection = useCallback((next: RhythmSection) => setRhythmSectionState(next), []);
  const setDiarySection = useCallback((next: DiarySection) => setDiarySectionState(next), []);
  const setDiaryQuickLaunch = useCallback(
    (next: 'idea' | null) => setDiaryQuickLaunchState(next),
    [],
  );
  const open = useCallback((next: Exclude<Overlay, null>) => setOverlay(next), []);
  const close = useCallback(() => setOverlay(null), []);
  const setTasks = useCallback(
    (patch: Partial<TasksView>) => setTasksState(old => ({ ...old, ...patch })),
    [],
  );
  const setCalendar = useCallback(
    (patch: Partial<CalendarView>) => setCalendarState(old => ({ ...old, ...patch })),
    [],
  );
  const setLedger = useCallback(
    (patch: Partial<LedgerView>) => setLedgerState(old => ({ ...old, ...patch })),
    [],
  );
  const value = useMemo(
    () => ({
      tab,
      setTab,
      rhythmSection,
      setRhythmSection,
      fragmentDraft,
      diarySection,
      setDiarySection,
      diaryQuickLaunch,
      setDiaryQuickLaunch,
      overlay,
      open,
      close,
      tasks,
      setTasks,
      calendar,
      setCalendar,
      ledger,
      setLedger,
    }),
    [
      tab,
      setTab,
      rhythmSection,
      setRhythmSection,
      fragmentDraft,
      diarySection,
      setDiarySection,
      diaryQuickLaunch,
      setDiaryQuickLaunch,
      overlay,
      open,
      close,
      tasks,
      setTasks,
      calendar,
      setCalendar,
      ledger,
      setLedger,
    ],
  );
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}
