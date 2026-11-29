import type { ModuleId } from '../domain/modules';
import type { OperationArea } from '../domain/operationSchema';

type Args = Record<string, unknown>;
type Kind = string | ((args: Args) => string);
type Reference = { kind: Kind; field: string };
export type ToolPolicy = {
  module?: ModuleId;
  handler: 'core' | 'tutoring' | 'wellness';
  effect: 'query' | 'write' | 'confirmation' | 'phone';
  creates?: string;
  references?: Reference[];
  query?: { kind: Kind; field: 'records' | 'sources' };
};

const query = (module: ModuleId, handler: ToolPolicy['handler'], kind: string): ToolPolicy => ({
  module,
  handler,
  effect: 'query',
  query: { kind, field: 'records' },
});
const create = (
  module: ModuleId,
  handler: ToolPolicy['handler'],
  kind: string,
  references?: Reference[],
): ToolPolicy => ({ module, handler, effect: 'write', creates: kind, references });
const update = (module: ModuleId, handler: ToolPolicy['handler'], kind: string): ToolPolicy => ({
  module,
  handler,
  effect: 'write',
  references: [{ kind, field: 'id' }],
});

/** Authority for module access, dispatch, fresh-ID checks and result IDs. Unknown tools fail closed. */
export const toolPolicies: Record<string, ToolPolicy> = {
  prepare_phone_action: { handler: 'core', effect: 'phone' },
  request_delete_records: { handler: 'core', effect: 'confirmation' },
  query_records: {
    handler: 'core',
    effect: 'query',
    query: { kind: a => String(a.kind), field: 'records' },
  },
  query_categories: { handler: 'core', effect: 'query' },
  add_category: { handler: 'core', effect: 'write' },
  query_ledger_summary: { module: 'ledger', handler: 'core', effect: 'query' },
  create_repeating_events: { module: 'calendar', handler: 'core', effect: 'write' },
  create_task: create('tasks', 'core', 'task'),
  update_task: update('tasks', 'core', 'task'),
  create_event: create('calendar', 'core', 'event', [{ kind: 'task', field: 'taskId' }]),
  update_event: update('calendar', 'core', 'event'),
  create_transaction: create('ledger', 'core', 'transaction'),
  update_transaction: update('ledger', 'core', 'transaction'),
  batch_reclassify_transactions: { module: 'ledger', handler: 'core', effect: 'write' },
  query_tutoring: {
    module: 'tutoring',
    handler: 'tutoring',
    effect: 'query',
    query: { kind: a => String(a.kind), field: 'records' },
  },
  query_tutoring_sources: {
    module: 'tutoring',
    handler: 'tutoring',
    effect: 'query',
    query: { kind: 'tutoring_source', field: 'sources' },
  },
  create_tutoring_source: create('tutoring', 'tutoring', 'tutoring_source'),
  update_tutoring_source: update('tutoring', 'tutoring', 'tutoring_source'),
  create_tutoring_project: create('tutoring', 'tutoring', 'tutoring_project'),
  update_tutoring_project: update('tutoring', 'tutoring', 'tutoring_project'),
  create_tutoring_session: create('tutoring', 'tutoring', 'tutoring_session', [
    { kind: 'tutoring_project', field: 'projectId' },
  ]),
  update_tutoring_session: update('tutoring', 'tutoring', 'tutoring_session'),
  complete_tutoring_session: update('tutoring', 'tutoring', 'tutoring_session'),
  create_tutoring_payment: create('tutoring', 'tutoring', 'tutoring_payment', [
    { kind: 'tutoring_session', field: 'sessionId' },
  ]),
  update_tutoring_payment: update('tutoring', 'tutoring', 'tutoring_payment'),
  void_tutoring_payment: { module: 'tutoring', handler: 'core', effect: 'confirmation' },
  query_income_summary: { module: 'tutoring', handler: 'tutoring', effect: 'query' },
  query_exercises: query('fitness', 'wellness', 'exercise'),
  query_exercise_options: { module: 'fitness', handler: 'wellness', effect: 'query' },
  create_exercise: create('fitness', 'wellness', 'exercise'),
  update_exercise: update('fitness', 'wellness', 'exercise'),
  query_workouts: query('fitness', 'wellness', 'workout'),
  create_workout: create('fitness', 'wellness', 'workout'),
  update_workout: update('fitness', 'wellness', 'workout'),
  query_fitness_summary: { module: 'fitness', handler: 'wellness', effect: 'query' },
  query_focus_sessions: query('focus', 'wellness', 'focus_session'),
  create_focus_session: create('focus', 'wellness', 'focus_session', [
    { kind: 'task', field: 'taskId' },
  ]),
  update_focus_session: update('focus', 'wellness', 'focus_session'),
  query_focus_templates: query('focus', 'wellness', 'focus_template'),
  create_focus_template: create('focus', 'wellness', 'focus_template'),
  update_focus_template: update('focus', 'wellness', 'focus_template'),
  query_focus_categories: query('focus', 'wellness', 'focus_category'),
  create_focus_category: create('focus', 'wellness', 'focus_category'),
  update_focus_category: update('focus', 'wellness', 'focus_category'),
  query_focus_summary: { module: 'focus', handler: 'wellness', effect: 'query' },
};

export function toolPolicy(name: string): ToolPolicy {
  const policy = Object.hasOwn(toolPolicies, name) ? toolPolicies[name] : undefined;
  if (!policy) throw Error('助手请求了当前版本不支持的操作，请重新说明要完成的事项');
  return policy;
}
const resolveKind = (kind: Kind, args: Args) => (typeof kind === 'string' ? kind : kind(args));
export function toolReferences(name: string, args: Args) {
  if (name === 'batch_reclassify_transactions') {
    if (!Array.isArray(args.ids)) throw Error('请提供已查询的账目编号');
    return args.ids.map(id => {
      if (typeof id !== 'string' || !id) throw Error('账目编号无效');
      return { kind: 'transaction', id };
    });
  }
  const refs = (toolPolicy(name).references ?? []).map(ref => ({
    kind: resolveKind(ref.kind, args),
    id: args[ref.field],
  }));
  // Linked task IDs supplied in partial updates also require a fresh lookup.
  if (name === 'update_event') {
    const changes = args.changes as Args | undefined;
    if (changes?.taskId) refs.push({ kind: 'task', id: changes.taskId });
  }
  return refs.filter(
    (ref): ref is { kind: string; id: string } => typeof ref.id === 'string' && !!ref.id,
  );
}
export function resultRecordIds(name: string, args: Args, result: unknown): string[] {
  const policy = toolPolicy(name);
  const data = result as {
    record?: { id: string };
    records?: { id: string }[];
    sources?: string[];
  };
  if (policy.query) {
    const kind = resolveKind(policy.query.kind, args);
    return policy.query.field === 'sources'
      ? (data.sources ?? []).map(id => `${kind}:${id}`)
      : (data.records ?? []).map(row => `${kind}:${row.id}`);
  }
  if (policy.creates && data.record) return [`${policy.creates}:${data.record.id}`];
  if (name === 'create_repeating_events') return (data.records ?? []).map(row => `event:${row.id}`);
  return [];
}

const moduleAreas: Record<ModuleId, OperationArea[]> = {
  rhythm: [],
  diary: [],
  tasks: ['tasks', 'taskCategories'],
  calendar: ['events', 'eventCategories'],
  ledger: ['transactions', 'expenseCategories', 'incomeCategories'],
  tutoring: ['projects', 'sessions', 'payments', 'sources', 'transactions'],
  fitness: ['workouts', 'exerciseCatalog'],
  focus: ['focusSessions', 'focusCategories', 'focusTemplates'],
};
const kindAreas: Record<string, OperationArea[]> = {
  task: ['tasks'],
  event: ['events'],
  transaction: ['transactions'],
  tutoring_project: ['projects'],
  tutoring_session: ['sessions'],
  tutoring_payment: ['payments'],
  tutoring_source: ['sources'],
  exercise: ['exerciseCatalog'],
  workout: ['workouts'],
  focus_session: ['focusSessions'],
  focus_template: ['focusTemplates'],
  focus_category: ['focusCategories'],
};
/** Conservative read-set: a changed queried collection requires fresh model reasoning. */
export function toolReadAreas(name: string, args: Args): OperationArea[] {
  const policy = toolPolicy(name);
  if (name === 'prepare_phone_action' || name === 'query_exercise_options') return [];
  if (name === 'query_records') return kindAreas[String(args.kind)] ?? [];
  const dependencies = policy.module ? [...moduleAreas[policy.module]] : [];
  if (name === 'query_categories' || name === 'add_category')
    dependencies.push('taskCategories', 'eventCategories', 'expenseCategories', 'incomeCategories');
  if (policy.module === 'calendar' || policy.module === 'tutoring')
    dependencies.push('events', 'sessions');
  for (const ref of toolReferences(name, args)) dependencies.push(...(kindAreas[ref.kind] ?? []));
  if (name === 'request_delete_records') {
    for (const item of (args.items as { kind: string }[]) ?? [])
      dependencies.push(...(kindAreas[item.kind] ?? []));
  }
  return [...new Set(dependencies)];
}
