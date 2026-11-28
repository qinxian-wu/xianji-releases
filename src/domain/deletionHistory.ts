import { confirmDeletion, prepareDeletion, deletionLabels } from './deletion';
import type { DeletionRequest } from './deletion';
import type { Database } from './domain';
import type { Modules } from './modules';
import { recordOperation } from './operations';

/** Validate the entire user's confirmation before preparing any persisted edit.
 * Each approved target has its own inverse; dependent row edits stay together.
 */
export function confirmDeletionWithHistory(
  db: Database,
  request: DeletionRequest,
  modules: Modules,
) {
  confirmDeletion(db, request, modules);
  let next = db;
  for (const item of request.items) {
    const current = prepareDeletion(next, { items: [{ kind: item.kind, id: item.id }] });
    next = recordOperation(
      next,
      confirmDeletion(next, current, modules),
      `删除${deletionLabels[item.kind]} · ${item.title}`,
    ).db;
  }
  return next;
}
