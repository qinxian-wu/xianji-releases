import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { daySchema, eventsOnDay, offsetDay } from '../../domain/domain';
import type { Event } from '../../domain/domain';
import { ledgerRange } from '../../domain/ledger';
import './calendarWeeks.css';

const monday = (day: string) => ledgerRange(day, 'week').start;
const contains = (start: string, day: string) => day >= start && day <= offsetDay(start, 13);
const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

export function CalendarWeekPicker({
  today,
  selectedDay,
  events,
  onSelect,
}: {
  today: string;
  selectedDay: string;
  events: Event[];
  onSelect: (day: string) => void;
}) {
  const currentWeek = monday(today);
  const [start, setStart] = useState(() =>
    contains(currentWeek, selectedDay) ? currentWeek : monday(selectedDay),
  );
  // Selecting the second row keeps both rows in place. External date changes
  // (including notification taps) bring an out-of-range day into view immediately.
  const visibleStart = contains(start, selectedDay) ? start : monday(selectedDay);
  useEffect(() => {
    if (start !== visibleStart) setStart(visibleStart);
  }, [start, visibleStart]);
  function shift(direction: -1 | 1) {
    setStart(offsetDay(visibleStart, direction * 7));
    onSelect(offsetDay(selectedDay, direction * 7));
  }
  function weekLabel(day: string) {
    return day === currentWeek
      ? '本周'
      : day === offsetDay(currentWeek, 7)
        ? '下周'
        : day === offsetDay(currentWeek, -7)
          ? '上周'
          : '这一周';
  }
  function rangeLabel(day: string) {
    const end = offsetDay(day, 6);
    const includeYear =
      day.slice(0, 4) !== end.slice(0, 4) || day.slice(0, 4) !== today.slice(0, 4);
    const label = (value: string) => (includeYear ? value : value.slice(5)).replaceAll('-', '.');
    return `${label(day)} — ${label(end)}`;
  }
  return (
    <div className="calendar-week-picker">
      <div className="calendar-toolbar">
        <input
          aria-label="选择日程日期"
          type="date"
          value={selectedDay}
          onChange={e => {
            const result = daySchema.safeParse(e.target.value);
            if (result.success) onSelect(result.data);
          }}
        />
        <div>
          <button
            type="button"
            className="icon-button"
            aria-label="上一周"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setStart(currentWeek);
              onSelect(today);
            }}
          >
            回到今天
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="下一周"
            onClick={() => shift(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="calendar-two-weeks" aria-label="连续两周日期">
        {[visibleStart, offsetDay(visibleStart, 7)].map(week => (
          <section
            className="calendar-week-row"
            key={week}
            data-week-start={week}
            aria-label={`${weekLabel(week)} ${rangeLabel(week)}`}
          >
            <div className="calendar-week-heading">
              <strong>{weekLabel(week)}</strong>
              <span>{rangeLabel(week)}</span>
            </div>
            <div className="week-strip">
              {Array.from({ length: 7 }, (_, i) => {
                const day = offsetDay(week, i),
                  count = eventsOnDay(events, day).length;
                return (
                  <button
                    key={day}
                    type="button"
                    data-day={day}
                    className={selectedDay === day ? 'selected' : ''}
                    aria-pressed={selectedDay === day}
                    aria-current={day === today ? 'date' : undefined}
                    aria-label={`${day} 星期${weekdays[i]}${day === today ? ' 今天' : ''}，${count ? `${count}项日程` : '暂无日程'}`}
                    onClick={() => onSelect(day)}
                  >
                    <small>{weekdays[i]}</small>
                    <strong>{Number(day.slice(8))}</strong>
                    <i aria-hidden="true" className={count ? 'has-events' : ''} />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
