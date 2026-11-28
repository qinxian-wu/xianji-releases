import { Check, Flag, Repeat } from 'lucide-react';
import type { Task } from '../../domain/domain';

export function dueLabel(due: string | null, today: string) {
  if (!due) return '';
  if (due === today) return '今天';
  const [y, m, d] = due.split('-');
  return y === today.slice(0, 4)
    ? `${Number(m)}月${Number(d)}日`
    : `${y}年${Number(m)}月${Number(d)}日`;
}

export function TaskRow({
  task,
  today,
  busy,
  toggle,
  edit,
}: {
  task: Task;
  today: string;
  busy: boolean;
  toggle: () => void;
  edit: () => void;
}) {
  const done = task.status === 'done';
  const overdue = !!task.due && task.due < today && !done;
  return (
    <div className={`task-row${done ? ' is-done' : ''}`}>
      <button
        disabled={busy}
        className={`check-button${done ? ' checked' : ''}`}
        aria-label={`${done ? '标为未完成' : '完成'}：${task.title}`}
        onClick={toggle}
      >
        {done && <Check size={14} strokeWidth={3} />}
      </button>
      <button className="row-main" onClick={edit} disabled={busy}>
        <span className="row-title">{task.title}</span>
        <span className="row-meta">
          {task.priority === 'high' && (
            <span className="priority">
              <Flag size={11} />
              重要
            </span>
          )}
          {task.due && (
            <span className={overdue ? 'overdue' : ''}>
              {overdue ? '已逾期 · ' : ''}
              {dueLabel(task.due, today)}
            </span>
          )}
          {task.repeat && <Repeat size={11} aria-label="重复任务" />}
          <span className="row-category">{task.category}</span>
          {task.note && <span className="note-preview">{task.note}</span>}
        </span>
      </button>
    </div>
  );
}
