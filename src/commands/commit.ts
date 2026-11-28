import { assertFocusAvailability } from '../domain/wellness';
import type { Database } from '../domain/domain';
import { databaseSchema } from '../domain/domain';
import { recordOperation } from '../domain/operations';

/** Shared commit preparation for manual forms and already-journaled assistant batches. */
export function prepareCommit(before: Database, next: Database, label: string, journaled = false) {
  const validated = databaseSchema.parse(next);
  assertFocusAvailability(validated);
  const recorded = journaled ? validated : recordOperation(before, validated, label).db;
  const existing = new Set((before.operationHistory ?? []).map(item => item.id));
  return {
    db: recorded,
    operationIds: (recorded.operationHistory ?? [])
      .filter(item => !existing.has(item.id))
      .map(item => item.id),
  };
}
