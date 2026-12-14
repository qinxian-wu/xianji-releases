import { useMemo, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Clock3, Plus } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { offsetDay } from '../../domain/domain';
import { Sheet } from '../../ui/Sheet';
import { useRecordCommands } from '../records/useRecordCommands';
import { useMinute } from '../today/useMinute';
import { draftEvent, hhmm, minutes } from './availability';
import { CalendarFilter, CalendarHeader } from './CalendarControls';
import { buildTimetable, gridEnd, gridStart, hourStarts, itemsInCell } from './timetable';
import type { TimetableBlock, TimetableItem } from './timetable';
import './timetable.css';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const monthDay = (day: string) => `${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`;
const percent = (minutes: number) => (100 * minutes) / (gridEnd - gridStart) + '%';
const category = (item: TimetableItem) => (item.kind === 'lesson' ? '辅导' : item.record.category);

function tone(item: TimetableItem) {
  if (item.kind === 'lesson') return 'violet';
  switch (item.record.category) {
    case '工作':
      return 'blue';
    case '学习':
      return 'violet';
    case '运动':
    case '健康':
      return 'green';
    case '社交':
    case '就医':
      return 'rose';
    case '生活':
    case '出行':
      return 'amber';
    default:
      return 'slate';
  }
}

function timeLabel(item: TimetableItem, day: string) {
  const format = (time: string) =>
    time.startsWith(day)
      ? time.slice(11)
      : `${time.slice(0, 4) === day.slice(0, 4) ? monthDay(time.slice(0, 10)) : time.slice(0, 10)} ${time.slice(11)}`;
  return `${format(item.record.start)} – ${format(item.record.end)}`;
}

function ScheduleBlock({ block, day }: { block: TimetableBlock; day: string }) {
  const { start, end, items } = block;
  const duration = end - start;
  const multiple = items.length > 1;
  const continued = items[0].record.start < day + 'T' + hhmm(gridStart);
  const lines = duration < 60 ? 1 : duration < 120 ? 2 : duration < 150 ? 3 : 4;
  return (
    <div
      aria-hidden="true"
      className={`timetable-block${duration < 30 ? ' is-short' : ''}`}
      data-tone={multiple ? 'mixed' : tone(items[0])}
      style={{ top: percent(start - gridStart), height: percent(duration) }}
    >
      {duration >= 30 && (
        <strong style={{ WebkitLineClamp: lines }}>
          {multiple ? `${items.length} 项` : items[0].record.title}
        </strong>
      )}
      {duration >= 90 && (
        <span className="num">{multiple ? '重叠' : continued ? '延续' : hhmm(start)}</span>
      )}
    </div>
  );
}

export function WeekTimetable() {
  const { db, modules, today, busy } = useApp();
  const { calendar: view, setCalendar, setTab, open } = useNavigation();
  const commands = useRecordCommands();
  const now = useMinute();
  const current = minutes(now.slice(11));
  const { start, end, days, count } = useMemo(
    () => buildTimetable(db, view.day, view.category, !!modules.tutoring),
    [db, view.day, view.category, modules.tutoring],
  );
  const [cell, setCell] = useState<{ day: string; hour: number } | null>(null);
  const details = cell
    ? itemsInCell(days.find(d => d.day === cell.day)?.blocks ?? [], cell.hour)
    : [];
  const range =
    start.slice(0, 7) === end.slice(0, 7)
      ? `${monthDay(start)} – ${Number(end.slice(8))}日`
      : `${monthDay(start)} – ${monthDay(end)}`;
  const thisWeek = start <= today && today <= end;
  const year =
    start.slice(0, 4) === end.slice(0, 4)
      ? start.slice(0, 4)
      : start.slice(0, 4) + ' – ' + end.slice(0, 4);
  function add(day: string, hour: number) {
    setCell(null);
    open({
      type: 'record',
      kind: 'event',
      prefill: {
        ...draftEvent(day, hour, 60),
        ...(view.category ? { category: view.category } : {}),
      },
    });
  }
  function edit(item: TimetableItem) {
    setCell(null);
    if (item.kind === 'lesson') setTab('tutoring');
    else commands.openRecord('event', item.record);
  }

  return (
    <>
      <CalendarHeader
        subtitle={`${thisWeek ? '本周' : year + '年'} · ${count ? count + ' 项安排' : '表内暂无安排'}`}
      />
      <section className="timetable" aria-label="周日程表">
        <div className="timetable-toolbar">
          <div className="timetable-range">
            <button
              className="icon-button"
              aria-label="上一周"
              onClick={() => setCalendar({ day: offsetDay(view.day, -7) })}
            >
              <ChevronLeft size={19} />
            </button>
            <strong aria-live="polite">{range}</strong>
            <button
              className="icon-button"
              aria-label="下一周"
              onClick={() => setCalendar({ day: offsetDay(view.day, 7) })}
            >
              <ChevronRight size={19} />
            </button>
          </div>
          <button
            className="text-button"
            aria-label="回到本周"
            onClick={() => setCalendar({ day: today })}
          >
            本周
          </button>
          <CalendarFilter />
        </div>
        <div className="timetable-head">
          <Clock3 size={15} aria-hidden="true" />
          {days.map(({ day }, i) => (
            <button
              key={day}
              aria-current={day === today ? 'date' : undefined}
              aria-label={`${day} 星期${weekdays[i]}，查看全天安排`}
              onClick={() => setCalendar({ day, mode: 'list' })}
            >
              <span>{weekdays[i]}</span>
              <strong className="num">{Number(day.slice(8))}</strong>
            </button>
          ))}
        </div>
        <div className="timetable-body">
          <div className="timetable-axis num" aria-hidden="true">
            {[...hourStarts, gridEnd].map(hour => (
              <span key={hour} style={{ top: percent(hour - gridStart) }}>
                {hhmm(hour)}
              </span>
            ))}
          </div>
          {days.map(({ day, blocks }, index) => (
            <div
              key={day}
              className={`timetable-column${day === today ? ' is-today' : ''}`}
              data-day={day}
              role="group"
              aria-label={day + ' 星期' + weekdays[index]}
            >
              {hourStarts.map(hour => {
                const items = itemsInCell(blocks, hour);
                const summary = items.length
                  ? items.map(i => i.record.title).join('、')
                  : '添加日程';
                return (
                  <button
                    key={hour}
                    className="timetable-cell"
                    aria-label={`${day} ${hhmm(hour)} 至 ${hhmm(hour + 60)}，${summary}`}
                    disabled={busy}
                    onClick={() => (items.length ? setCell({ day, hour }) : add(day, hour))}
                  />
                );
              })}
              {blocks.map(block => (
                <ScheduleBlock key={block.start} block={block} day={day} />
              ))}
              {day === now.slice(0, 10) && current >= gridStart && current < gridEnd && (
                <i
                  className="timetable-now"
                  aria-label={'当前时间 ' + hhmm(current)}
                  style={{ top: percent(current - gridStart) }}
                />
              )}
            </div>
          ))}
        </div>
        <div className="timetable-foot">
          <span>点日期看全天，点空格加日程</span>
          <button
            className="text-button"
            onClick={() => open({ type: 'plan', day: view.day < today ? today : view.day })}
          >
            <CalendarClock size={16} />
            找空档
          </button>
        </div>
      </section>
      {cell && (
        <Sheet
          title={monthDay(cell.day) + ' · ' + hhmm(cell.hour) + ' – ' + hhmm(cell.hour + 60)}
          close={() => setCell(null)}
        >
          <div className="timetable-details">
            {details.map(item => (
              <button
                key={item.kind + item.record.id}
                data-tone={tone(item)}
                disabled={busy}
                onClick={() => edit(item)}
              >
                <span>
                  <small>{timeLabel(item, cell.day)}</small>
                  <strong>{item.record.title}</strong>
                  <small>
                    {category(item)}
                    {item.kind === 'lesson' && ' · 前往辅导'}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
            <button className="add-inline" disabled={busy} onClick={() => add(cell.day, cell.hour)}>
              <Plus size={18} />
              添加日程
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
