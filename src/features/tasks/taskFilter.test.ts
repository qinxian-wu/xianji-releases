import { expect, it } from 'vitest';
import { taskResults, taskView } from './taskFilter';
import { taskSchema } from '../../domain/domain';
const today = '2026-12-31';
const tasks = [
  null,
  '2026-12-30',
  today,
  today,
  '2027-01-01',
  '2027-01-07',
  '2027-01-08',
  '2026-12-29',
].map((due, i) =>
  taskSchema.parse({
    title: 'Task ' + i,
    id: String(i),
    due,
    note: '标记 ' + i,
    category: i % 2 ? '生活' : '工作',
    createdAt: '',
    updatedAt: '',
    status: [3, 7].includes(i) ? 'done' : 'todo',
  }),
);
it('首页手头事项总数和待处理下钻使用同一范围，包含未定日与逾期，排除明天', () => {
  const home = taskResults(tasks, today, taskView('inbox', 'all'));
  const list = taskResults(tasks, today, taskView('inbox'));
  expect(home).toMatchObject({ todo: 3, done: 1, all: 4 });
  expect(home.todo).toBe(list.visible.length);
  expect(list.visible.map(t => t.id)).toEqual(['1', '2', '0']);
});
it('逾期仅列出尚未完成的过期任务', () => {
  expect(taskResults(tasks, today, taskView('overdue', 'all')).visible.map(t => t.id)).toEqual([
    '1',
  ]);
});
it('未来七天从明天开始，跨年到第七天止', () => {
  expect(taskResults(tasks, today, taskView('next')).visible.map(t => t.id)).toEqual(['4', '5']);
});
it('今天截止和未定日期各自独立', () => {
  expect(taskResults(tasks, today, taskView('undated')).visible.map(t => t.id)).toEqual(['0']);
  expect(taskResults(tasks, today, taskView('today'))).toMatchObject({ todo: 1, done: 1, all: 2 });
});
it('按分类、备注和全角关键词组合筛选后各状态计数同步更新', () => {
  const r = taskResults(tasks, today, {
    ...taskView('inbox', 'all'),
    category: '工作',
    search: '  ＴａＳＫ   标记   2 ',
  });
  expect(r).toMatchObject({ todo: 1, done: 0, all: 1 });
  expect(r.visible[0].id).toBe('2');
});
it('排序不改原数组，切换首页入口不复用之前的筛选值', () => {
  const ids = tasks.map(t => t.id);
  const v = taskView('today');
  v.category = '生活';
  v.search = 'abc';
  taskResults(tasks, today, taskView('all', 'all'));
  expect(tasks.map(t => t.id)).toEqual(ids);
  expect(taskView('inbox')).toEqual({ search: '', category: '', date: 'inbox', filter: 'todo' });
});
