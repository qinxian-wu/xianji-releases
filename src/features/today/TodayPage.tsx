import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  Coffee,
  Dumbbell,
  Leaf,
  Lightbulb,
  ListTodo,
  NotebookPen,
  Plus,
  Wallet,
  CalendarClock,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { conflictsFor, eventsOnDay, money, offsetDay } from '../../domain/domain';
import { tutoringTotals } from '../../domain/tutoring';
import { ledgerRange } from '../../domain/ledger';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { RecordActions } from '../../ui/RecordActions';
import { TaskItem } from '../tasks/TaskItem';
import { taskResults, taskView } from '../tasks/taskFilter';
import type { TaskDate } from '../tasks/taskFilter';
import { EventRow } from '../calendar/EventRow';
import { lessonsOnDay } from '../calendar/availability';
import { useRecordCommands } from '../records/useRecordCommands';
import { durationText, nowItem } from './nowItem';
import { useMinute } from './useMinute';
import { DayScene } from './DayScene';
import './today.css';

const weekdays = ['日', '一', '二', '三', '四', '五', '六'];

function Tile({
  value,
  unit,
  label,
  icon,
  onClick,
  detail,
}: {
  value: ReactNode;
  unit?: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  detail?: string;
}) {
  return (
    <button className="today-tile" onClick={onClick}>
      <span>
        {icon}
        {label}
      </span>
      <strong className="num">
        {value}
        {unit && <i>{unit}</i>}
      </strong>
      {detail && <small>{detail}</small>}
    </button>
  );
}

export function TodayPage() {
  const app = useApp();
  const { db, modules, activeModules, today, busy } = app;
  const nav = useNavigation();
  const commands = useRecordCommands();
  const minute = useMinute();
  const now = nowItem(db, modules, minute);
  const date = new Date(today + 'T12:00');
  const hour = Number(minute.slice(11, 13));
  const light = hour < 6 || hour >= 19 ? 'night' : hour >= 16 ? 'dusk' : 'day';
  const tasks = taskResults(modules.tasks ? db.tasks : [], today, taskView('inbox', 'all'));
  const events = modules.calendar ? eventsOnDay(db.events, today) : [];
  const lessons = lessonsOnDay(db, today, !!modules.tutoring);
  const agenda = [
    ...events.map(event => ({ start: event.start, end: event.end, event })),
    ...lessons.map(lesson => ({ start: lesson.start!, end: lesson.end!, lesson })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const todayExpense = db.transactions
    .filter(t => t.date === today && t.kind === 'expense')
    .reduce((sum, t) => sum + t.amountCents, 0);
  const week = ledgerRange(today, 'week');
  const weekWorkouts = db.workouts.filter(
    w => w.status === 'done' && w.date >= week.start && w.date <= week.end,
  ).length;
  const todayWorkouts = db.workouts.filter(w => w.date === today);
  const tileCount = (['tasks', 'calendar', 'ledger', 'tutoring', 'fitness'] as const).filter(
    m => modules[m],
  ).length;
  const empty =
    (!modules.tasks || !db.tasks.length) &&
    (!modules.calendar || !db.events.length) &&
    (!modules.ledger || !db.transactions.length) &&
    (!modules.tutoring || !db.tutoring.projects.length) &&
    (!modules.fitness || !db.workouts.length) &&
    (!modules.diary ||
      !(
        db.diaries?.length ||
        db.rhythm?.diaryFragments?.length ||
        db.rhythm?.diaryIdeas?.length ||
        db.rhythm?.diaryDraftSessions?.length
      )) &&
    (!modules.rhythm || !db.rhythm?.days.length);
  const openTasks = (scope: TaskDate) => {
    nav.setTasks(taskView(scope, scope === 'all' ? 'all' : 'todo'));
    nav.setTab('tasks');
  };
  const calendar = (day = today, mode: 'week' | 'list' = 'week') => {
    nav.setTab('calendar', { day, category: '', mode });
  };
  const goNow = () => {
    if (now?.kind === 'overdue') openTasks('overdue');
    else if (now?.kind === 'lesson') nav.setTab('tutoring');
    else if (now?.kind === 'rhythm') {
      nav.setRhythmSection('week');
      nav.setTab('rhythm');
    } else if (now)
      calendar(now.start.slice(0, 10) < today ? today : now.start.slice(0, 10), 'list');
    else if (tasks.todo) openTasks('inbox');
    else if (modules.calendar) nav.open({ type: 'plan', day: today });
    else nav.open({ type: 'quick' });
  };
  const activity =
    now?.kind === 'overdue'
      ? '已逾期 · ' + now.count + ' 件'
      : now?.phase === 'ongoing'
        ? '正在进行'
        : now
          ? durationText(now.minutes) + '后开始'
          : tasks.todo
            ? '下一件事'
            : '';
  const clock = (value: string) => {
    const day = value.slice(0, 10);
    const label =
      day === today
        ? ''
        : day === offsetDay(today, 1)
          ? '明天 '
          : day === offsetDay(today, -1)
            ? '昨天 '
            : day.slice(5).replace('-', '/') + ' ';
    return label + value.slice(11, 16);
  };
  const summary =
    now?.kind === 'overdue'
      ? '查看逾期任务'
      : now
        ? clock(now.start) +
          ' – ' +
          clock(now.end) +
          (now.phase === 'ongoing' ? ' · 剩 ' + durationText(now.minutes) : ' · ' + now.detail)
        : tasks.todo
          ? '还有 ' + tasks.todo + ' 件待处理'
          : modules.calendar
            ? '找一段空档'
            : '记下一件事';
  const next =
    now?.title ??
    (tasks.todo
      ? tasks.visible[0].title
      : empty
        ? '从一件小事开始'
        : tasks.done
          ? '手头的事都完成了'
          : '留一点时间给自己');
  const plan = () => nav.open({ type: 'plan', day: today });
  return (
    <>
      <section className={'day-cover sky-' + light}>
        <DayScene minute={minute} />
        <h1>
          今天<span>.</span>
          <small>
            {date.getMonth() + 1}月{date.getDate()}日　星期{weekdays[date.getDay()]}
          </small>
        </h1>
        {activeModules.length > 0 && (
          <button
            type="button"
            className={
              'day-message ' +
              (now ? 'now-card is-' + (now.kind === 'overdue' ? 'overdue' : now.phase) : '')
            }
            onClick={goNow}
          >
            {activity && (
              <span>
                <i />
                {activity}
              </span>
            )}
            <strong>{next}</strong>
            <small className="num">
              {summary}
              <ChevronRight size={14} />
            </small>
          </button>
        )}
      </section>
      {tileCount > 0 && (
        <div className="today-tiles stats-strip module-stats" data-count={tileCount}>
          {modules.tasks && (
            <Tile
              icon={<ListTodo />}
              label="待处理"
              value={tasks.todo}
              unit="件"
              onClick={() => openTasks('inbox')}
            />
          )}
          {modules.calendar && (
            <Tile
              icon={<CalendarDays />}
              label="今日安排"
              value={agenda.length}
              unit="项"
              onClick={() => calendar()}
            />
          )}
          {modules.ledger && (
            <Tile
              icon={<Wallet />}
              label="今日支出"
              value={'¥' + money(todayExpense)}
              onClick={() => {
                nav.setLedger({ day: today, period: 'day', category: '', kind: 'expense' });
                nav.setTab('ledger');
              }}
            />
          )}
          {modules.tutoring && (
            <Tile
              icon={<BookOpen />}
              label="辅导档案"
              value={db.tutoring.projects.filter(p => p.status === 'active').length}
              unit="份"
              detail={'待收 ¥' + money(tutoringTotals(db.tutoring).outstandingCents)}
              onClick={() => nav.setTab('tutoring')}
            />
          )}
          {modules.fitness && (
            <Tile
              icon={<Dumbbell />}
              label="本周训练"
              value={weekWorkouts}
              unit="次"
              onClick={() => nav.setTab('fitness')}
            />
          )}
        </div>
      )}
      {(modules.rhythm || modules.diary || modules.calendar) && (
        <div className="day-links">
          {modules.calendar && (
            <button onClick={plan}>
              <span>
                <CalendarClock />
              </span>
              找空档
            </button>
          )}
          {modules.rhythm && (
            <button onClick={() => nav.setTab('rhythm')}>
              <span>
                <Leaf />
              </span>
              生活节律
            </button>
          )}
          {modules.diary && (
            <>
              <button
                onClick={() => {
                  nav.setDiarySection('diary');
                  nav.setTab('diary');
                }}
              >
                <span>
                  <NotebookPen />
                </span>
                写日记
              </button>
              <button
                onClick={() => {
                  nav.setDiarySection('ideas');
                  nav.setDiaryQuickLaunch('idea');
                  nav.setTab('diary');
                }}
              >
                <span>
                  <Lightbulb />
                </span>
                聊灵感
              </button>
            </>
          )}
        </div>
      )}
      {activeModules.length === 0 ? (
        <div className="modules-empty card">
          <h2>留一个简单的开始</h2>
          <p>所有功能都已关闭，已有记录仍在。需要时开启想用的功能。</p>
          <button className="black-button" onClick={() => nav.open({ type: 'settings' })}>
            选择功能模块
          </button>
        </div>
      ) : (
        empty && (
          <div className="welcome-card">
            <h2>先记下，再一件件完成。</h2>
            <div className="welcome-actions">
              <button className="black-button" onClick={() => nav.open({ type: 'quick' })}>
                <Plus size={17} />
                添加第一件事
              </button>
              <button className="text-button" onClick={app.startDemo}>
                先看看示例 <ArrowRight size={14} />
              </button>
            </div>
            <button
              className="text-button assistant-nudge"
              onClick={() => nav.open({ type: 'assistant' })}
            >
              也可以直接告诉助手，它会帮你分好类
            </button>
          </div>
        )
      )}
      {modules.tasks && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>
              手头的事{' '}
              {tasks.all > 0 && (
                <span className="day-progress">
                  <b aria-hidden="true">
                    <i style={{ width: (tasks.done / tasks.all) * 100 + '%' }} />
                  </b>
                  {tasks.done}/{tasks.all} 完成
                </span>
              )}
            </h2>
            <button onClick={() => openTasks('all')}>
              全部任务 <ChevronRight size={14} />
            </button>
          </div>
          {tasks.all ? (
            <div className="record-list">
              {tasks.visible.slice(0, 5).map(t => (
                <TaskItem task={t} key={t.id} />
              ))}
            </div>
          ) : (
            <p className="quiet-placeholder">
              <CheckCheck size={18} />
              {empty ? '今天的待办，会在这里排好队' : '今天的事情都安排好了'}
            </p>
          )}
          <button
            className="add-inline"
            onClick={() => commands.openRecord('task')}
            disabled={busy}
          >
            <Plus size={18} />
            添加任务
          </button>
        </section>
      )}
      {(modules.calendar || lessons.length > 0) && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>今天的时间</h2>
            <button onClick={() => (modules.calendar ? calendar() : nav.setTab('tutoring'))}>
              {modules.calendar ? '查看日程' : '查看辅导'} <ChevronRight size={14} />
            </button>
          </div>
          {agenda.length ? (
            <div className="record-list">
              {agenda.slice(0, 7).map(item => {
                if ('event' in item) {
                  const e = item.event;
                  return (
                    <RecordActions
                      key={'event-' + e.id}
                      title={e.title}
                      disabled={busy}
                      edit={() => commands.openRecord('event', e)}
                      remove={() => commands.remove('event', e.id, '已删除日程')}
                    >
                      <EventRow
                        event={e}
                        day={today}
                        conflict={conflictsFor(db.events, e).length > 0}
                        onClick={() => commands.openRecord('event', e)}
                      />
                    </RecordActions>
                  );
                }
                const s = item.lesson;
                return (
                  <button
                    key={'lesson-' + s.id}
                    className="tutor-calendar-link"
                    onClick={() => nav.setTab('tutoring')}
                  >
                    <span className="event-time num">
                      {item.start.slice(0, 10) < today ? '00:00' : item.start.slice(11)}
                      <small>{item.end.slice(0, 10) > today ? '跨日' : item.end.slice(11)}</small>
                    </span>
                    <span>
                      <strong>{s.title}</strong>
                      <small>
                        辅导 · {db.tutoring.projects.find(p => p.id === s.projectId)?.student}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="quiet-placeholder">
              <Coffee size={18} />
              还没有安排，给自己留点自由时间
            </p>
          )}
        </section>
      )}
      {modules.fitness && todayWorkouts.length > 0 && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>今天的训练</h2>
            <button onClick={() => nav.setTab('fitness')}>
              健身 <ChevronRight size={14} />
            </button>
          </div>
          <div className="record-list">
            {todayWorkouts.map(w => (
              <button key={w.id} className="today-plain-row" onClick={() => nav.setTab('fitness')}>
                <Dumbbell size={18} />
                <span>
                  <strong>{w.title}</strong>
                  <small>{w.exercises.map(e => e.name).join('、')}</small>
                </span>
                <b>{w.status === 'done' ? '已完成' : '计划'}</b>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
