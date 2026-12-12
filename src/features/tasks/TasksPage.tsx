import { ListTodo, Plus, Search, X } from 'lucide-react';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { taskCategories } from '../../domain/categories';
import { taskDistribution } from '../../domain/statistics';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { PageHeader } from '../../ui/PageHeader';

import { CategoryFilter } from '../../ui/CategoryFilter';
import { DistributionCard } from '../../ui/DistributionCard';
import { Empty } from '../../ui/feedback';
import { useRecordCommands } from '../records/useRecordCommands';
import { TaskItem } from './TaskItem';
import { taskDates, taskResults, taskView } from './taskFilter';
import type { TaskDate } from './taskFilter';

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
  const result = taskResults(db.tasks, today, view);
  const { visible } = result;
  const filtered = !!(view.search || view.category || view.date !== 'all');
  const emptyTitle = filtered
    ? '没有符合条件的任务'
    : view.filter === 'done'
      ? '完成的事，也值得被看见'
      : '下一件事，是什么？';
  const emptyText = filtered ? '可以调整日期、关键词或分类。' : '点击下方按钮，把它记下来。';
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
            maxLength={160}
          />
          {view.search && (
            <button
              type="button"
              aria-label="清空任务搜索"
              onClick={() => setTasks({ search: '' })}
            >
              <X size={16} />
            </button>
          )}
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
              <span className="segment-count">{result[value]}</span>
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
            <ChoicePicker
              hideLabel
              label="筛选任务日期"
              value={view.date}
              options={Object.entries(taskDates).map(([id, label]) => ({
                id,
                label,
                subtitle:
                  id === 'inbox'
                    ? '今天截止、逾期和未定日期的待办'
                    : id === 'next'
                      ? '从明天起算'
                      : undefined,
              }))}
              onChange={id =>
                setTasks({ date: id as TaskDate, ...(id === 'overdue' ? { filter: 'todo' } : {}) })
              }
            />
          </div>
          {filtered && (
            <button className="text-button" onClick={() => setTasks(taskView('all', view.filter))}>
              清除筛选
            </button>
          )}
        </div>
        {view.date === 'inbox' && (
          <p className="field-hint">今天截止的任务，以及逾期和未定日期的待办</p>
        )}
      </div>
      <div className="task-list record-list">
        {visible.map(t => (
          <TaskItem key={t.id} task={t} />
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
            date: 'all',
            filter: id === '已完成' ? 'done' : id === '待完成' ? 'todo' : 'all',
            category: '',
            search: '',
          })
        }
      />
    </>
  );
}
