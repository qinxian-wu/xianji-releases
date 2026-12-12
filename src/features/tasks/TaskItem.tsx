import type { Task } from '../../domain/domain';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { RecordActions } from '../../ui/RecordActions';
import { useRecordCommands } from '../records/useRecordCommands';
import { TaskRow } from './TaskRow';

export function TaskItem({ task, day }: { task: Task; day?: string }) {
  const { today, modules, busy } = useApp();
  const nav = useNavigation();
  const commands = useRecordCommands();
  const edit = () => commands.openRecord('task', task);
  return (
    <RecordActions
      title={task.title}
      disabled={busy}
      edit={edit}
      plan={
        modules.calendar && task.status === 'todo'
          ? () => nav.open({ type: 'plan', day: day && day > today ? day : today, taskId: task.id })
          : undefined
      }
      remove={() => commands.remove('task', task.id, '已删除任务')}
    >
      <TaskRow
        task={task}
        today={today}
        busy={busy}
        toggle={() => void commands.toggleTask(task)}
        edit={edit}
      />
    </RecordActions>
  );
}
