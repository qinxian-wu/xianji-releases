import { CalendarRange, List } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { eventCategories } from '../../domain/categories';
import { CategoryFilter } from '../../ui/CategoryFilter';
import { PageHeader } from '../../ui/PageHeader';

export function CalendarHeader({ subtitle }: { subtitle: string }) {
  const { calendar, setCalendar } = useNavigation();
  return (
    <PageHeader
      title="日程"
      subtitle={subtitle}
      trailing={
        <div className="segmented calendar-modes" role="group" aria-label="日程视图">
          {(
            [
              ['list', '列表', List],
              ['week', '日程表', CalendarRange],
            ] as const
          ).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              className={calendar.mode === mode ? 'selected' : ''}
              aria-pressed={calendar.mode === mode}
              onClick={() => setCalendar({ mode })}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      }
    />
  );
}

export function CalendarFilter() {
  const { db } = useApp();
  const { calendar, setCalendar } = useNavigation();
  return (
    <CategoryFilter
      presets={[...eventCategories, ...db.categoryCatalog.event]}
      records={db.events}
      value={calendar.category}
      onChange={category => setCalendar({ category })}
      label="筛选日程分类"
    />
  );
}
