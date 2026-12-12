import { databaseSchema, newId } from './domain';
import type { Database } from './domain';

/** Synthetic pre-0.12 rows used by archive, undo and review tests only. */
export function withArchivedTimer(db: Database, taskId: string | null = null) {
  const at = new Date().toISOString();
  const row = {
    id: newId(),
    createdAt: at,
    updatedAt: at,
    title: '历史计时样本',
    category: db.focusCategories[0],
    note: '',
    taskId,
    targetSeconds: 1500,
    status: 'active',
    segments: [{ start: at, end: new Date(Date.now() + 1500000).toISOString() }],
  };
  return databaseSchema.parse({ ...db, focusSessions: [...db.focusSessions, row] });
}
