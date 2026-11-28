import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { recordInput, saveRecord } from '../../domain/domain';
import type { RecordKind, RecordValue, Task } from '../../domain/domain';
import { createRepeatingEvents } from '../../domain/repeatingEvents';
import type { EventRepeat } from '../../domain/repeatingEvents';
import { confirmDeletion, prepareDeletion } from '../../domain/deletion';
import type { DeletableKind } from '../../domain/deletion';
import { kindModule } from '../../domain/modules';
import { errorText } from '../../ui/feedback';
import { kindLabels } from './kinds';

/**
 * Everyday record writes used by every page. All deletions — tasks, events, accounts,
 * tutoring, workouts, catalog entries, focus records — go through the same
 * prepareDeletion/confirmDeletion rules the assistant uses, so link protections
 * (tutoring payments, used categories) are identical everywhere.
 */
export function useRecordCommands() {
  const app = useApp();
  const nav = useNavigation();
  const { db, modules } = app;

  function openRecord(kind: RecordKind, record?: RecordValue) {
    if (!modules[kindModule(kind)!]) {
      app.notify('请先在设置开启这个模块');
      return;
    }
    if (
      kind === 'transaction' &&
      record &&
      db.tutoring.payments.some(p => p.transactionId === record.id)
    ) {
      if (modules.tutoring) nav.setTab('tutoring');
      app.notify(
        modules.tutoring
          ? '这笔收入来自辅导收款，可让助手更正，或在辅导档案中更正收款'
          : '这笔收入来自辅导收款，请先在设置开启家教辅导后更正',
      );
      return;
    }
    nav.open({ type: 'record', kind, record });
  }

  async function toggleTask(task: Task) {
    try {
      await app.mutate(async () => {
        await app.commit(
          saveRecord(
            db,
            'task',
            { ...recordInput(task), status: task.status === 'done' ? 'todo' : 'done' },
            task.id,
          ).db,
          task.status === 'done' ? '已恢复为待办' : '又完成了一件事',
        );
      });
    } catch (e) {
      app.notify(errorText(e));
    }
  }

  async function saveForm(
    kind: RecordKind,
    input: unknown,
    record?: RecordValue,
    repeat?: EventRepeat,
  ) {
    await app.mutate(async () => {
      await app.commit(
        kind === 'event' && !record
          ? createRepeatingEvents(db, input, repeat)
          : saveRecord(db, kind, input, record?.id).db,
        `${record ? '已修改' : '已添加'}${kindLabels[kind]}`,
      );
      nav.close();
    });
  }

  /** Deletes one record after the caller's own confirmation; errors reach the caller. */
  async function remove(kind: DeletableKind, id: string, label: string) {
    await app.mutate(async () => {
      const request = prepareDeletion(db, { items: [{ kind, id }] });
      await app.commit(confirmDeletion(db, request, modules), label);
    });
  }

  /** Commits an already computed database (pages with their own domain helpers). */
  async function save(next: typeof db, label: string) {
    await app.mutate(async () => {
      await app.commit(next, label);
    });
  }

  return { openRecord, toggleTask, saveForm, remove, save };
}
