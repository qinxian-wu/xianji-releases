import { assertFocusAvailability } from './wellness';
import { cloneDatabase, databaseSchema, newId } from './domain';
import type { Database } from './domain';
import type { Change, Operation, OperationArea } from './operationSchema';

export const operationLabels: Record<OperationArea, string> = {
  rhythm: '生活节律',
  diaries: '日记',
  tasks: '任务',
  events: '日程',
  transactions: '账目',
  projects: '辅导档案',
  sessions: '辅导事项',
  payments: '辅导收款',
  taskCategories: '任务分类',
  eventCategories: '日程分类',
  expenseCategories: '支出分类',
  incomeCategories: '收入分类',
  sources: '辅导来源',
  workouts: '训练',
  exerciseCatalog: '运动目录',
  focusSessions: '专注',
  focusCategories: '专注分类',
  focusTemplates: '专注模板',
};
const areas = Object.keys(operationLabels) as OperationArea[];
const categoryAreas = {
  taskCategories: 'task',
  eventCategories: 'event',
  expenseCategories: 'expense',
  incomeCategories: 'income',
} as const;
type Value = Exclude<Change['before'], null>;
function rows(db: Database, area: OperationArea): Value[] {
  if (area === 'rhythm') return db.rhythm ? [db.rhythm] : [];
  if (area === 'diaries') return db.diaries ?? [];
  if (area in categoryAreas)
    return db.categoryCatalog[categoryAreas[area as keyof typeof categoryAreas]];
  if (area === 'projects' || area === 'sessions' || area === 'payments' || area === 'sources')
    return db.tutoring[area];
  return db[
    area as
      | 'tasks'
      | 'events'
      | 'transactions'
      | 'workouts'
      | 'exerciseCatalog'
      | 'focusSessions'
      | 'focusCategories'
      | 'focusTemplates'
  ];
}
function replaceRows(db: Database, area: OperationArea, values: Value[]) {
  if (area === 'rhythm') {
    db.rhythm = values[0] as Database['rhythm'];
    return;
  }
  // Schema validation after the complete inverse checks row types and all links.
  const target: Record<string, unknown> =
    area in categoryAreas
      ? db.categoryCatalog
      : area === 'projects' || area === 'sessions' || area === 'payments' || area === 'sources'
        ? db.tutoring
        : db;
  target[area in categoryAreas ? categoryAreas[area as keyof typeof categoryAreas] : area] = values;
}
const idOf = (row: Value) => (typeof row === 'string' ? row : String(row.id));
function canonical(value: unknown): unknown {
  return Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => [key, canonical(item)]),
        )
      : value;
}
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export function changeTitle(change: Change) {
  const value = change.after ?? change.before;
  return typeof value === 'string'
    ? value
    : typeof value?.title === 'string'
      ? value.title
      : typeof value?.name === 'string'
        ? value.name
        : change.area === 'payments'
          ? `收款 ¥${(Number(value?.amountCents ?? 0) / 100).toFixed(2)}`
          : change.id;
}
export function operationChanges(
  before: Database,
  after: Database,
  includeLearnedCategories = false,
): Change[] {
  const changes: Change[] = [];
  for (const area of areas) {
    const oldRows = rows(before, area),
      newRows = rows(after, area);
    const old = new Map(oldRows.map((row, index) => [idOf(row), { row, index }]));
    const next = new Map(newRows.map((row, index) => [idOf(row), { row, index }]));
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      const a = old.get(id),
        b = next.get(id);
      if (!equal(a?.row ?? null, b?.row ?? null))
        changes.push({
          area,
          id,
          before: a?.row ?? null,
          after: b?.row ?? null,
          index: a?.index ?? b!.index,
        });
    }
  }
  // Categories automatically learned from records remain selectable after undo.
  // Explicit removals/renames include their catalog changes even when they
  // also update linked business rows (for example merging tutoring sources).
  const hasRecords = changes.some(c => !c.area.endsWith('Categories') && c.area !== 'sources');
  const editedCatalogs = new Set(
    changes
      .filter(c => (c.area.endsWith('Categories') || c.area === 'sources') && c.before !== null)
      .map(c => c.area),
  );
  return hasRecords && !includeLearnedCategories
    ? changes.filter(
        c => (!c.area.endsWith('Categories') && c.area !== 'sources') || editedCatalogs.has(c.area),
      )
    : changes;
}

/** Apply an assistant's staged changes to the latest database, never replace later user work. */
export function mergeStagedDatabase(
  base: Database,
  staged: Database,
  current: Database,
  readAreas: OperationArea[] = [],
): Database {
  for (const area of new Set(readAreas)) {
    if (!equal(rows(base, area), rows(current, area)))
      throw Error(
        `等待助手期间「${operationLabels[area]}」已变化，本轮未保存。你的最新操作已保留，请重新发送指令以查询最新记录。`,
      );
  }
  const next = cloneDatabase(current);
  const oldIds = new Set((base.operationHistory ?? []).map(row => row.id));
  const added = (staged.operationHistory ?? []).filter(row => !oldIds.has(row.id));
  const explicitChanges = new Set(
    added.flatMap(row => row.changes.map(change => `${change.area}:${change.id}`)),
  );
  for (const change of operationChanges(base, staged, true)) {
    const values = [...rows(next, change.area)];
    const index = values.findIndex(row => idOf(row) === change.id);
    const actual = index < 0 ? null : values[index];
    // Both writers can independently learn the same category from their records.
    // Only inferred additions are idempotent; explicit category operations still conflict
    // so their later undo cannot remove a category created by the other writer.
    if (
      change.before === null &&
      typeof change.after === 'string' &&
      equal(actual, change.after) &&
      !explicitChanges.has(`${change.area}:${change.id}`)
    )
      continue;
    if (!equal(actual, change.before))
      throw Error(`「${changeTitle(change)}」在等待期间已被修改，本轮未保存，最新记录保持不变。`);
    if (change.after === null) values.splice(index, 1);
    else if (index < 0) values.push(change.after);
    else values[index] = change.after;
    replaceRows(next, change.area, values);
  }
  next.operationHistory = [...added, ...(current.operationHistory ?? [])].slice(0, 200);
  while (
    next.operationHistory.length > 1 &&
    new TextEncoder().encode(JSON.stringify(next.operationHistory)).length > MAX_BYTES
  )
    next.operationHistory.pop();
  const parsed = databaseSchema.safeParse(next);
  if (!parsed.success) throw Error('等待期间记录的关联关系已变化，本轮未保存，请重新查询后操作。');
  return parsed.data;
}
const MAX_BYTES = 3_000_000;
export function recordOperation(
  before: Database,
  after: Database,
  label: string,
): { db: Database; operation?: Operation } {
  const changes = operationChanges(before, after);
  if (!changes.length) return { db: after };
  const operation: Operation = {
    id: newId(),
    at: new Date().toISOString(),
    label: label.slice(0, 300),
    state: 'applied',
    changes,
  };
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
  if (bytes(operation) > MAX_BYTES) {
    operation.changes = [];
    operation.unavailable = '本次变更过大，未保存逐项撤销内容；需要时请预览并恢复整库备份。';
  }
  const history = [operation, ...(before.operationHistory ?? [])].slice(0, 200);
  while (history.length > 1 && bytes(history) > MAX_BYTES) history.pop();
  return { db: databaseSchema.parse({ ...after, operationHistory: history }), operation };
}
export function reverseOperation(db: Database, id: string): Database {
  const operation = db.operationHistory?.find(row => row.id === id);
  if (!operation || operation.state !== 'applied') throw Error('这次操作已撤销或不在保留的历史中');
  if (operation.unavailable || !operation.changes.length)
    throw Error(operation.unavailable || '没有可撤销的记录');
  const seen = new Set<string>();
  for (const change of operation.changes) {
    const key = `${change.area}:${change.id}`;
    if (seen.has(key)) throw Error('操作记录重复，不能撤销');
    seen.add(key);
    const current = rows(db, change.area).find(row => idOf(row) === change.id) ?? null;
    if (!equal(current, change.after))
      throw Error(
        `「${changeTitle(change)}」后来已被修改、删除或重新创建。本次未撤销，后续改动保持不变。`,
      );
    if (change.before !== null && idOf(change.before) !== change.id)
      throw Error('操作记录编号不一致，不能撤销');
  }
  const next = cloneDatabase(db);
  for (const change of operation.changes) {
    const values = [...rows(next, change.area)];
    const index = values.findIndex(row => idOf(row) === change.id);
    if (change.before === null) {
      if (index >= 0) values.splice(index, 1);
    } else if (index >= 0) values[index] = change.before;
    else values.splice(Math.min(change.index, values.length), 0, change.before);
    replaceRows(next, change.area, values);
  }
  next.operationHistory = next.operationHistory!.map(row =>
    row.id === id ? { ...row, state: 'undone', undoneAt: new Date().toISOString() } : row,
  );
  const parsed = databaseSchema.safeParse(next);
  if (!parsed.success)
    throw Error(
      '后续记录与这次操作存在关联，直接撤销会破坏任务、课时或收款关系。本次未撤销，请先处理相关后续操作。',
    );
  assertFocusAvailability(parsed.data);
  // A category currently used by newer records must not silently reappear after
  // schema normalization while the history claims it was removed.
  for (const change of operation.changes)
    if (
      change.area.endsWith('Categories') &&
      change.before === null &&
      rows(parsed.data, change.area).some(row => idOf(row) === change.id)
    )
      throw Error('这个分类已被后续记录使用，本次未撤销。');
  for (const change of operation.changes)
    if (
      change.area === 'sources' &&
      change.before === null &&
      parsed.data.tutoring.projects.some(project => project.organization === change.id)
    )
      throw Error('这个来源已被后续档案使用，本次未撤销。');
  return parsed.data;
}
