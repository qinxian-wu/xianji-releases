import { CalendarDays, Plus } from 'lucide-react';
import { conflictsFor, eventsOnDay, offsetDay } from '../../domain/domain';
import { eventCategories } from '../../domain/categories';
import { calendarDistribution } from '../../domain/statistics';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { PageHeader } from '../../ui/PageHeader';
import { RecordActions } from '../../ui/RecordActions';
import { CategoryFilter } from '../../ui/CategoryFilter';
import { DistributionCard } from '../../ui/DistributionCard';
import { Empty } from '../../ui/feedback';
import { useRecordCommands } from '../records/useRecordCommands';
import { TaskRow } from '../tasks/TaskRow';
import { CalendarWeekPicker } from './CalendarWeekPicker';
import { EventRow } from './EventRow';

const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
export function dayTitle(day: string, today: string) {
  if (day === today) return '今天';
  if (day === offsetDay(today, 1)) return '明天';
  if (day === offsetDay(today, -1)) return '昨天';
  const date = new Date(`${day}T12:00`);
  const prefix = day.slice(0, 4) === today.slice(0, 4) ? '' : `${day.slice(0, 4)}年`;
  return `${prefix}${date.getMonth() + 1}月${date.getDate()}日 周${weekdays[date.getDay()]}`;
}

export function CalendarPage() {
  const { db, modules, today, busy } = useApp();
  const { calendar: view, setCalendar, setTab } = useNavigation();
  const commands = useRecordCommands();
  const day = view.day;
  const events = eventsOnDay(db.events, day).filter(
    e => !view.category || e.category === view.category,
  );
  const lessons = modules.tutoring
    ? db.tutoring.sessions.filter(
        s =>
          s.status !== 'cancelled' &&
          !!s.start &&
          !!s.end &&
          s.start < `${offsetDay(day, 1)}T00:00` &&
          s.end > `${day}T00:00`,
      )
    : [];
  const dueTasks = modules.tasks ? db.tasks.filter(t => t.due === day && t.status === 'todo') : [];
  return (
    <>
      <PageHeader title="日程" subtitle={`${dayTitle(day, today)} · ${events.length} 项安排`} />
      <CalendarWeekPicker
        today={today}
        selectedDay={day}
        events={db.events}
        onSelect={next => setCalendar({ day: next })}
      />
      <div className="filter-row">
        <CategoryFilter
          presets={[...eventCategories, ...db.categoryCatalog.event]}
          records={db.events}
          value={view.category}
          onChange={category => setCalendar({ category })}
          label="筛选日程分类"
        />
      </div>
      <section className="feed-section">
        <div className="section-heading">
          <h2>{dayTitle(day, today)}的安排</h2>
          <span className="muted">{events.length} 项</span>
        </div>
        <div className="record-list">
          {events.map(e => (
            <RecordActions
              key={e.id}
              title={e.title}
              disabled={busy}
              edit={() => commands.openRecord('event', e)}
              remove={() => commands.remove('event', e.id, '已删除日程')}
            >
              <EventRow
                event={e}
                day={day}
                conflict={conflictsFor(db.events, e).length > 0}
                onClick={() => commands.openRecord('event', e)}
              />
            </RecordActions>
          ))}
        </div>
        {!events.length && !lessons.length && (
          <Empty
            icon={<CalendarDays size={26} />}
            title="这一天还很宽敞"
            text="为工作、休息或想做的事留出一段时间。"
          />
        )}
        <button className="add-inline" disabled={busy} onClick={() => commands.openRecord('event')}>
          <Plus size={18} />
          添加日程
        </button>
      </section>
      {lessons.length > 0 && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>当天辅导</h2>
          </div>
          <div className="record-list">
            {lessons.map(s => (
              <button className="tutor-calendar-link" key={s.id} onClick={() => setTab('tutoring')}>
                <span className="event-time num">
                  {s.start!.slice(0, 10) < day ? '00:00' : s.start!.slice(11)}
                  <small>{s.end!.slice(0, 10) > day ? '跨日' : s.end!.slice(11)}</small>
                </span>
                <span>
                  <strong>{s.title}</strong>
                  <small>{db.tutoring.projects.find(p => p.id === s.projectId)?.student}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      {dueTasks.length > 0 && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>当天截止的任务</h2>
          </div>
          <div className="record-list">
            {dueTasks.map(t => (
              <RecordActions
                key={t.id}
                title={t.title}
                disabled={busy}
                edit={() => commands.openRecord('task', t)}
                remove={() => commands.remove('task', t.id, '已删除任务')}
              >
                <TaskRow
                  task={t}
                  today={today}
                  busy={busy}
                  toggle={() => void commands.toggleTask(t)}
                  edit={() => commands.openRecord('task', t)}
                />
              </RecordActions>
            ))}
          </div>
        </section>
      )}
      <DistributionCard
        title="日程时间分布"
        rows={calendarDistribution(db.events, day)}
        format={value =>
          (value / 60).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 小时'
        }
        scope={`${day} · 按分类统计当天时长，跨日只计当天部分；重叠安排分别累计，不含辅导`}
        selected={view.category}
        onSelect={category => setCalendar({ category })}
      />
    </>
  );
}
