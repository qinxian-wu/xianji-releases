import { ListTodo, Plus, Search } from 'lucide-react';
import type { Task } from '../../domain/domain';
import { taskCategories } from '../../domain/categories';
import { taskDistribution } from '../../domain/statistics';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { PageHeader } from '../../ui/PageHeader';
import { RecordActions } from '../../ui/RecordActions';
import { CategoryFilter } from '../../ui/CategoryFilter';
import { DistributionCard } from '../../ui/DistributionCard';
import { Empty } from '../../ui/feedback';
import { useRecordCommands } from '../records/useRecordCommands';
import { TaskRow } from './TaskRow';

/** Open first, then important, then by due date; undated tasks last. */
export const sortTasks = (tasks: Task[]) =>
  [...tasks].sort(
    (a, b) =>
      (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) ||
      (a.priority === 'high' ? 0 : 1) - (b.priority === 'high' ? 0 : 1) ||
      (a.due || '9999').localeCompare(b.due || '9999'),
  );

const filters = [
  ['todo', '待完成'],
  ['done', '已完成'],
  ['all', '全部'],
] as const;

export function TasksPage() {
  const { db, today, busy } = useApp();
  const { tasks: view, setTasks } = useNavigation();
  const commands = useRecordCommands();
  const pending = db.tasks.filter(t => t.status === 'todo').length;
  const visible = sortTasks(
    db.tasks.filter(
      t =>
        (!view.todayOnly || t.due === today) &&
        (view.filter === 'all' || t.status === view.filter) &&
        (!view.category || t.category === view.category) &&
        `${t.title} ${t.note} ${t.category}`.includes(view.search),
    ),
  );
  const emptyTitle =
    view.search || view.category
      ? '没有找到相关任务'
      : view.todayOnly
        ? view.filter === 'todo'
          ? '今天截止的任务都处理好了'
          : '今天没有符合条件的任务'
        : view.filter === 'done'
          ? '完成的事，也值得被看见'
          : '下一件事，是什么？';
  const emptyText = view.todayOnly
    ? '可切换「查看全部日期」查看其他任务。'
    : view.search || view.category
      ? '试试其他关键词或分类。'
      : '点击下方按钮，把它记下来。';
  return (
    <>
      <PageHeader title="任务" subtitle={`${pending} 项待完成 · 共 ${db.tasks.length} 项`} />
      <div className="page-stack">
        <label className="search-field">
          <Search size={17} />
          <input
            value={view.search}
            onChange={e => setTasks({ search: e.target.value })}
            aria-label="搜索任务"
            placeholder="搜索任务、备注或分类"
          />
        </label>
        <div className="segmented tab-filter" role="group" aria-label="完成状态">
          {filters.map(([value, label]) => (
            <button
              key={value}
              className={view.filter === value ? 'selected active' : ''}
              aria-pressed={view.filter === value}
              onClick={() => setTasks({ filter: value })}
            >
              {label}
              <span className="segment-count">
                {value === 'all'
                  ? db.tasks.length
                  : db.tasks.filter(t => t.status === value).length}
              </span>
            </button>
          ))}
        </div>
        <div className="filter-row">
          <CategoryFilter
            presets={[...taskCategories, ...db.categoryCatalog.task]}
            records={db.tasks}
            value={view.category}
            onChange={category => setTasks({ category })}
            label="筛选任务分类"
          />
          <div className="task-date-filter">
            <button
              type="button"
              className="chip"
              aria-label="只看今天截止"
              aria-pressed={view.todayOnly}
              onClick={() => setTasks({ todayOnly: !view.todayOnly })}
            >
              {view.todayOnly ? '今天截止 · 查看全部日期' : '只看今天截止'}
            </button>
          </div>
        </div>
        {view.todayOnly && (
          <p className="field-hint">
            {today} · 显示 {visible.length} 项；完成状态的计数涵盖全部日期。
          </p>
        )}
      </div>
      <div className="task-list record-list">
        {visible.map(t => (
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
      {!visible.length && (
        <Empty icon={<ListTodo size={26} />} title={emptyTitle} text={emptyText} />
      )}
      <button className="add-inline" onClick={() => commands.openRecord('task')} disabled={busy}>
        <Plus size={18} />
        添加任务
      </button>
      <DistributionCard
        title="任务完成分布"
        rows={taskDistribution(db.tasks)}
        format={value => value + ' 件'}
        scope="全部任务 · 点击图例筛选完成状态"
        selected={view.filter === 'done' ? '已完成' : view.filter === 'todo' ? '待完成' : ''}
        onSelect={id =>
          setTasks({
            todayOnly: false,
            filter: id === '已完成' ? 'done' : id === '待完成' ? 'todo' : 'all',
            category: '',
            search: '',
          })
        }
      />
    </>
  );
}
