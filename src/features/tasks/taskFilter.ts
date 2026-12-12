import { offsetDay } from '../../domain/domain';
import type { Task } from '../../domain/domain';
import { localMatch } from '../../domain/search';

export const taskDates = {
  all: '全部日期',
  inbox: '手头的事',
  today: '今天截止',
  overdue: '已逾期',
  next: '未来 7 天',
  undated: '未定日期',
};
export type TaskDate = keyof typeof taskDates;
export type TasksView = {
  filter: 'todo' | 'done' | 'all';
  search: string;
  category: string;
  date: TaskDate;
};

export function taskView(date: TaskDate = 'all', filter: TasksView['filter'] = 'todo'): TasksView {
  return { date, filter, search: '', category: '' };
}

/** Keep badge, list, and status counts on the same date/category/search scope. */
export function taskResults(tasks: Task[], today: string, view: TasksView) {
  const matches = localMatch(view.search);
  const last = offsetDay(today, 7);
  const inRange = ({ due, status }: Task) => {
    switch (view.date) {
      case 'inbox':
        return due === today || (status === 'todo' && (!due || due < today));
      case 'overdue':
        return !!due && due < today && status === 'todo';
      case 'today':
        return due === today;
      case 'next':
        return !!due && due > today && due <= last;
      case 'undated':
        return !due;
      case 'all':
        return true;
    }
  };
  const scope = tasks.filter(
    t =>
      inRange(t) &&
      (!view.category || t.category === view.category) &&
      matches(t.title, t.note, t.category),
  );
  const todo = scope.filter(t => t.status === 'todo').length;
  const visible = scope
    .filter(t => view.filter === 'all' || view.filter === t.status)
    .sort(
      (a, b) =>
        Number(a.status === 'done') - Number(b.status === 'done') ||
        Number(b.priority === 'high') - Number(a.priority === 'high') ||
        (a.due || '9999').localeCompare(b.due || '9999'),
    );
  return { visible, todo, done: scope.length - todo, all: scope.length };
}
