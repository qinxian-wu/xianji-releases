import { useMemo, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Clock3, Plus } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { daySchema, offsetDay } from '../../domain/domain';
import { Sheet } from '../../ui/Sheet';
import { durationText, localMinute } from '../today/nowItem';
import { useMinute } from '../today/useMinute';
import { busySpans, draftEvent, freeSpans, hhmm, minutes } from './availability';
import type { Span } from './availability';
import './planner.css';

function DayRail({ busy, now }: { busy: Span[]; now?: string }) {
  const pct = (n: number) => (n / 1440) * 100 + '%';
  return (
    <div className="day-rail" aria-hidden="true">
      <div>
        {busy.map(({ start, end }) => (
          <i key={start} style={{ left: pct(start), width: pct(end - start) }} />
        ))}
        {now && <b style={{ left: pct(minutes(now.slice(11))) }} />}
      </div>
      <div className="num">
        {['00', '06', '12', '18', '24'].map(t => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

export function CalendarAvailability({ day }: { day: string }) {
  const { db, modules, today } = useApp();
  const nav = useNavigation();
  const now = useMinute();
  const busy = useMemo(() => busySpans(db, day, !!modules.tutoring), [db, day, modules.tutoring]);
  const total = busy.reduce((sum, b) => sum + b.end - b.start, 0);
  return (
    <button
      type="button"
      className="calendar-availability"
      onClick={() => nav.open({ type: 'plan', day: day < today ? today : day })}
    >
      <span>
        <span>{total ? '已安排 ' + durationText(total) : '全天暂无安排'}</span>
        <strong>
          <CalendarClock size={15} />
          {day < today ? '找今天的空档' : '找空档'}
          <ChevronRight size={14} />
        </strong>
      </span>
      <DayRail busy={busy} now={day === today ? now : undefined} />
    </button>
  );
}

export function TimePlanner({ day: initial, taskId }: { day: string; taskId?: string }) {
  const { db, modules, today, busy: saving, notify } = useApp();
  const nav = useNavigation();
  const [day, setDay] = useState(initial);
  const [from, setFrom] = useState('08:00'),
    [until, setUntil] = useState('22:00');
  const [length, setLength] = useState(30);
  const now = useMinute();
  const task =
    modules.tasks && taskId
      ? db.tasks.find(t => t.id === taskId && t.status === 'todo')
      : undefined;
  const busy = useMemo(() => busySpans(db, day, !!modules.tutoring), [db, day, modules.tutoring]);
  const invalid = !from || !until || from >= until;
  const slots = freeSpans(busy, day, now, from, until).filter(s => s.end - s.start >= length);
  const missing = !!taskId && !task;
  const choose = (start: number) => {
    const prefill = draftEvent(day, start, length, task);
    if (prefill.start <= localMinute()) {
      notify('这个时间已过，请重新选一个空档');
      return;
    }
    nav.open({ type: 'record', kind: 'event', prefill });
  };
  return (
    <Sheet title="找空档" close={nav.close} className="time-planner">
      {task && (
        <div className="plan-task">
          <CalendarClock size={17} />
          <strong>{task.title}</strong>
          {task.due && <small>{task.due} 截止</small>}
        </div>
      )}
      <div className="planner-date">
        <button
          className="icon-button"
          aria-label="前一天"
          disabled={day <= today}
          onClick={() => setDay(offsetDay(day, -1))}
        >
          <ChevronLeft size={18} />
        </button>
        <input
          aria-label="安排日期"
          type="date"
          min={today}
          value={day}
          onChange={e => {
            const d = e.target.value;
            if (d >= today && daySchema.safeParse(d).success) setDay(d);
          }}
        />
        <button
          className="icon-button"
          aria-label="后一天"
          onClick={() => setDay(offsetDay(day, 1))}
        >
          <ChevronRight size={18} />
        </button>
        <button type="button" className="text-button" onClick={() => setDay(today)}>
          今天
        </button>
      </div>
      <DayRail busy={busy} now={day === today ? now : undefined} />
      <div className="planner-range">
        <label>
          从
          <input
            type="time"
            aria-label="查找开始"
            value={from}
            onChange={e => setFrom(e.target.value)}
          />
        </label>
        <label>
          到
          <input
            type="time"
            aria-label="查找结束"
            value={until}
            onChange={e => setUntil(e.target.value)}
          />
        </label>
      </div>
      <div className="segmented" role="group" aria-label="需要时长">
        {[15, 30, 60, 90].map(n => (
          <button
            type="button"
            key={n}
            className={length === n ? 'selected' : ''}
            aria-pressed={length === n}
            onClick={() => setLength(n)}
          >
            {n} 分钟
          </button>
        ))}
      </div>
      <p className="field-hint">
        已避开全部分类的日程{modules.tutoring ? '和有时间的辅导课时' : ''}。
        {modules.rhythm ? '节律计划不占时。' : ''}点选后可调整，保存才写入日程。
      </p>
      {missing ? (
        <p role="alert">这项任务已变更，请返回任务列表。</p>
      ) : invalid ? (
        <p role="alert">请在同一天内选择开始和结束时间，结束须晚于开始。</p>
      ) : !slots.length ? (
        <div className="slot-empty">
          <Clock3 size={24} />
          这段时间没有足够的空档
          <button className="text-button" onClick={() => setDay(offsetDay(day, 1))}>
            看看后一天 <ChevronRight size={15} />
          </button>
        </div>
      ) : (
        <div className="slot-list">
          {slots.map(({ start, end }) => (
            <button
              className="plan-slot"
              key={start}
              disabled={saving}
              onClick={() => choose(start)}
            >
              <span>
                <strong className="num">
                  {hhmm(start)} – {hhmm(start + length)}
                </strong>
                <small>
                  空到 {hhmm(end)} · 共 {durationText(end - start)}
                </small>
              </span>
              <span>
                <Plus size={16} />
                安排
              </span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
