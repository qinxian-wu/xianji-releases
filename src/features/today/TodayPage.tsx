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
  Timer,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { conflictsFor, eventsOnDay, money, offsetDay } from '../../domain/domain';
import type { Task } from '../../domain/domain';
import { tutoringTotals } from '../../domain/tutoring';
import { ledgerRange } from '../../domain/ledger';
import { focusSummary } from '../../domain/wellness';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { PageHeader } from '../../ui/PageHeader';
import { RecordActions } from '../../ui/RecordActions';
import { useFocus } from '../focus/FocusController';
import { TaskRow } from '../tasks/TaskRow';
import { sortTasks } from '../tasks/TasksPage';
import { EventRow } from '../calendar/EventRow';
import { useRecordCommands } from '../records/useRecordCommands';
import { durationText, localMinute, nowItem } from './nowItem';
import type { NowItem } from './nowItem';

const weekdays = ['日', '一', '二', '三', '四', '五', '六'];

function Tile({
  value,
  unit,
  label,
  icon,
  onClick,
}: {
  value: ReactNode;
  unit?: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="today-tile" onClick={onClick}>
      <span className="today-tile-icon" aria-hidden="true">
        {icon}
      </span>
      <strong className="num">
        {value}
        {unit && <i>{unit}</i>}
      </strong>
      <span>{label}</span>
    </button>
  );
}

/** Minute-resolution local time for the 「此刻」 card; re-reads every 30 seconds. */
function useMinute() {
  const [minute, setMinute] = useState(localMinute);
  useEffect(() => {
    const timer = setInterval(() => setMinute(localMinute()), 30000);
    return () => clearInterval(timer);
  }, []);
  return minute;
}

const clock = (value: string) => value.slice(11, 16);

/** One line about right now: what is on, what starts within two hours, or what slipped. */
function NowCard({ item, onOpen }: { item: NowItem; onOpen: () => void }) {
  const label =
    item.kind === 'overdue'
      ? '已逾期'
      : item.phase === 'ongoing'
        ? '进行中'
        : `${durationText(item.minutes)}后开始`;
  const detail =
    item.kind === 'overdue'
      ? item.count > 1
        ? `共 ${item.count} 件任务过了截止日期`
        : '这件任务过了截止日期'
      : item.phase === 'ongoing'
        ? `${clock(item.start)}–${clock(item.end)} · 还剩 ${durationText(item.minutes)} · ${item.detail}`
        : `${clock(item.start)}–${clock(item.end)} · ${item.detail}`;
  return (
    <button
      type="button"
      className={`now-card ${item.kind === 'overdue' ? 'is-overdue' : `is-${item.phase}`}`}
      onClick={onOpen}
    >
      <span className="now-card-label">
        <i aria-hidden="true" />
        {label}
      </span>
      <strong>{item.title}</strong>
      <small className="num">{detail}</small>
      <ChevronRight size={18} className="now-card-chevron" aria-hidden="true" />
    </button>
  );
}

export function TodayPage() {
  const app = useApp();
  const { db, modules, activeModules, today, busy } = app;
  const nav = useNavigation();
  const focus = useFocus();
  const commands = useRecordCommands();
  const minute = useMinute();
  const now = nowItem(db, modules, minute);
  const date = new Date(`${today}T12:00`);
  const todayTasks = db.tasks.filter(
    t => t.due === today || (t.status === 'todo' && (!t.due || t.due < today)),
  );
  const todayEvents = eventsOnDay(db.events, today);
  const lessons = modules.tutoring
    ? db.tutoring.sessions.filter(
        s =>
          s.status !== 'cancelled' &&
          !!s.start &&
          !!s.end &&
          s.start < `${offsetDay(today, 1)}T00:00` &&
          s.end > `${today}T00:00`,
      )
    : [];
  const todayExpense = db.transactions
    .filter(t => t.date === today && t.kind === 'expense')
    .reduce((sum, t) => sum + t.amountCents, 0);
  const week = ledgerRange(today, 'week');
  const weekWorkouts = db.workouts.filter(
    w => w.status === 'done' && w.date >= week.start && w.date <= week.end,
  ).length;
  const todayWorkouts = db.workouts.filter(w => w.date === today);
  const focusMinutes = modules.focus
    ? Math.round(focusSummary(db, today, today, focus.now).seconds / 60)
    : 0;
  const tutor = tutoringTotals(db.tutoring);
  const tileCount = (
    ['tasks', 'calendar', 'ledger', 'tutoring', 'fitness', 'focus'] as const
  ).filter(m => modules[m]).length;
  const allEmpty =
    (!modules.tasks || !db.tasks.length) &&
    (!modules.calendar || !db.events.length) &&
    (!modules.ledger || !db.transactions.length) &&
    (!modules.tutoring || !db.tutoring.projects.length) &&
    (!modules.fitness || !db.workouts.length) &&
    (!modules.focus || !db.focusSessions.length);
  const renderTask = (t: Task) => (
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
  );

  return (
    <>
      <PageHeader
        title="今天"
        subtitle={`${date.getMonth() + 1}月${date.getDate()}日 · 星期${weekdays[date.getDay()]}`}
        trailing={
          <span className="day-stamp num" aria-hidden="true">
            {today.slice(8)}
            <small>{Number(today.slice(5, 7))}月</small>
          </span>
        }
      />
      {now && (
        <NowCard
          item={now}
          onOpen={() => {
            if (now.kind === 'overdue') {
              nav.setTasks({ todayOnly: false, filter: 'todo', category: '', search: '' });
              nav.setTab('tasks');
            } else if (now.kind === 'lesson') nav.setTab('tutoring');
            else if (now.kind === 'rhythm') {
              nav.setRhythmSection('week');
              nav.setTab('rhythm');
            } else {
              nav.setCalendar({ day: now.start.slice(0, 10) });
              nav.setTab('calendar');
            }
          }}
        />
      )}
      {(modules.rhythm || modules.diary) && (
        <div className="rhythm-entrypoints">
          {modules.rhythm && (
            <button onClick={() => nav.setTab('rhythm')}>
              <span className="rhythm-entry-icon" aria-hidden="true">
                <Leaf size={16} />
              </span>
              <span>
                <strong>生活节律</strong>
                <small>纸条、收支与回血</small>
              </span>
              <ChevronRight size={14} className="rhythm-entry-chevron" aria-hidden="true" />
            </button>
          )}
          {modules.diary && (
            <button
              onClick={() => {
                nav.setDiarySection('diary');
                nav.setTab('diary');
              }}
            >
              <span className="rhythm-entry-icon" aria-hidden="true">
                <NotebookPen size={16} />
              </span>
              <span>
                <strong>写下今天</strong>
                <small>日记与 AI 梳理</small>
              </span>
              <ChevronRight size={14} className="rhythm-entry-chevron" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {modules.diary && (
        <button
          type="button"
          className="idea-quick-entry"
          onClick={() => {
            nav.setDiarySection('ideas');
            nav.setDiaryQuickLaunch('idea');
            nav.setTab('diary');
          }}
        >
          <span className="idea-quick-icon" aria-hidden="true">
            <Lightbulb size={16} />
          </span>
          <span>
            <strong>突然冒出个 Idea？</strong>
            <small>和 AI 聊聊并单独存进灵感盒，不混进日记</small>
          </span>
          <ChevronRight size={15} className="rhythm-entry-chevron" aria-hidden="true" />
        </button>
      )}
      {activeModules.length > 0 ? (
        <div className="today-tiles stats-strip module-stats" data-count={tileCount}>
          {modules.tasks && (
            <Tile
              icon={<ListTodo size={16} />}
              value={todayTasks.filter(t => t.status === 'todo').length}
              unit="件"
              label="待处理"
              onClick={() => {
                nav.setTasks({ todayOnly: false });
                nav.setTab('tasks');
              }}
            />
          )}
          {modules.calendar && (
            <Tile
              icon={<CalendarDays size={16} />}
              value={todayEvents.length}
              unit="项"
              label="今日安排"
              onClick={() => {
                nav.setCalendar({ day: today });
                nav.setTab('calendar');
              }}
            />
          )}
          {modules.ledger && (
            <Tile
              icon={<Wallet size={16} />}
              value={`¥${money(todayExpense)}`}
              label="今日支出"
              onClick={() => {
                nav.setLedger({ day: today, period: 'day', category: '', kind: 'all' });
                nav.setTab('ledger');
              }}
            />
          )}
          {modules.tutoring && (
            <Tile
              icon={<BookOpen size={16} />}
              value={db.tutoring.projects.filter(p => p.status === 'active').length}
              unit="份"
              label={`辅导档案 · 待收 ¥${money(tutor.outstandingCents)}`}
              onClick={() => nav.setTab('tutoring')}
            />
          )}
          {modules.fitness && (
            <Tile
              icon={<Dumbbell size={16} />}
              value={weekWorkouts}
              unit="次"
              label="本周训练"
              onClick={() => nav.setTab('fitness')}
            />
          )}
          {modules.focus && (
            <Tile
              icon={<Timer size={16} />}
              value={focusMinutes}
              unit="分钟"
              label="今日专注"
              onClick={() => nav.setTab('focus')}
            />
          )}
        </div>
      ) : (
        <div className="modules-empty card">
          <h2>留一个简单的开始</h2>
          <p>所有功能都已关闭，已有记录仍在。需要时开启想用的功能。</p>
          <button className="black-button" onClick={() => nav.open({ type: 'settings' })}>
            选择功能模块
          </button>
        </div>
      )}

      {allEmpty && activeModules.length > 0 && (
        <div className="welcome-card">
          <span className="label-pill">从这里开始</span>
          <h2>先记下，再一件件完成。</h2>
          <p>把脑子里的事放下来，留一点空间给生活。</p>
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
      )}

      {modules.tasks && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>
              手头的事 <span>{todayTasks.length}</span>
            </h2>
            <button
              onClick={() => {
                nav.setTasks({ todayOnly: false });
                nav.setTab('tasks');
              }}
            >
              全部任务 <ChevronRight size={14} />
            </button>
          </div>
          {todayTasks.length ? (
            <div className="record-list">{sortTasks(todayTasks).slice(0, 5).map(renderTask)}</div>
          ) : (
            <p className="quiet-placeholder">
              <CheckCheck size={18} />
              {allEmpty ? '今天的待办，会在这里排好队' : '今天的事情都安排好了'}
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

      {modules.calendar && (
        <section className="feed-section">
          <div className="section-heading">
            <h2>今天的时间</h2>
            <button
              onClick={() => {
                nav.setCalendar({ day: today });
                nav.setTab('calendar');
              }}
            >
              查看日程 <ChevronRight size={14} />
            </button>
          </div>
          {todayEvents.length || lessons.length ? (
            <div className="record-list">
              {todayEvents.slice(0, 4).map(e => (
                <RecordActions
                  key={e.id}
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
              ))}
              {lessons.slice(0, 3).map(s => (
                <button
                  key={s.id}
                  className="tutor-calendar-link"
                  onClick={() => nav.setTab('tutoring')}
                >
                  <span className="event-time num">
                    {s.start!.slice(0, 10) < today ? '00:00' : s.start!.slice(11)}
                    <small>{s.end!.slice(0, 10) > today ? '跨日' : s.end!.slice(11)}</small>
                  </span>
                  <span>
                    <strong>{s.title}</strong>
                    <small>
                      辅导 · {db.tutoring.projects.find(p => p.id === s.projectId)?.student}
                    </small>
                  </span>
                </button>
              ))}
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
