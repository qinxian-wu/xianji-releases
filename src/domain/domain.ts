import { z } from 'zod';
import { defaultExerciseCatalog } from './exerciseLibrary';
import { emptyTutoring, tutoringSchema } from './tutoringSchema';
import { advanceOccurrence, shiftDateTime } from './recurrence';
import {
  exerciseCatalogSchema,
  focusTemplateSchema,
  workoutSchema,
  focusSessionSchema,
  focusCategorySchema,
  defaultFocusCategories,
} from './wellnessSchema';
import { operationSchema } from './operationSchema';
import { diarySchema, rhythmSchema } from './rhythmSchema';

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function offsetDay(day: string, count: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + count);
  return localDay(d);
}
export const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const d = new Date(`${value}T12:00:00`);
    return !Number.isNaN(d.getTime()) && localDay(d) === value;
  }, '日期无效');
const dateTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine(value => {
    const d = new Date(value);
    return (
      !Number.isNaN(d.getTime()) &&
      localDay(d) === value.slice(0, 10) &&
      d.getHours() === Number(value.slice(11, 13)) &&
      d.getMinutes() === Number(value.slice(14, 16))
    );
  }, '时间无效');
const title = z.string().trim().min(1, '请填写名称').max(160, '名称最多 160 字');
const note = z.string().max(2000).default('');
const category = z.string().trim().min(1, '请选择或填写分类').max(30, '分类最多 30 字');
export const taskInput = z
  .object({
    title,
    note,
    category: category.default('未分类'),
    due: daySchema.nullable().default(null),
    priority: z.enum(['normal', 'high']).default('normal'),
    status: z.enum(['todo', 'done']).default('todo'),
    reminderAt: dateTimeSchema.nullable().default(null),
    repeat: z
      .object({
        frequency: z.enum(['daily', 'weekly', 'monthly']),
        anchorDay: z.number().int().min(1).max(31),
        until: daySchema.nullable().default(null),
      })
      .nullable()
      .default(null),
    repeatFrom: z.string().nullable().default(null),
  })
  .strict();
export const eventInput = z
  .object({
    title,
    note,
    category: category.default('未分类'),
    start: dateTimeSchema,
    end: dateTimeSchema,
    taskId: z.string().nullable().default(null),
    reminderAt: dateTimeSchema.nullable().default(null),
    seriesId: z.string().nullable().default(null),
  })
  .strict()
  .refine(v => v.end > v.start, '结束时间须晚于开始时间');
export const transactionInput = z
  .object({
    title,
    note,
    amountCents: z.number().int().positive().max(99999999999),
    kind: z.enum(['expense', 'income']),
    category,
    date: daySchema,
  })
  .strict();
const metadata = { id: z.string().min(1), createdAt: z.string(), updatedAt: z.string() };
export const taskSchema = taskInput.extend(metadata);
export const eventSchema = z
  .object({ ...eventInput.shape, ...metadata })
  .refine(v => v.end > v.start, '结束时间须晚于开始时间');
export const transactionSchema = transactionInput.extend(metadata);
export type Task = z.infer<typeof taskSchema>;
export type Event = z.infer<typeof eventSchema>;
export type Transaction = z.infer<typeof transactionSchema>;
export const databaseSchema = z
  .object({
    version: z.literal(1),
    rhythm: rhythmSchema.optional(),
    diaries: z.array(diarySchema).max(20000).optional(),
    tasks: z.array(taskSchema).max(50000),
    events: z.array(eventSchema).max(50000),
    transactions: z.array(transactionSchema).max(50000),
    tutoring: tutoringSchema.default(emptyTutoring),
    focusTemplates: z.array(focusTemplateSchema).max(500).default([]),
    exerciseCatalog: z.array(exerciseCatalogSchema).max(1000).default(defaultExerciseCatalog),
    workouts: z.array(workoutSchema).max(50000).default([]),
    focusSessions: z.array(focusSessionSchema).max(50000).default([]),
    focusCategories: focusCategorySchema.default(defaultFocusCategories),
    tutoringSourceNameUpdated: z.literal(true).optional(),
    operationHistory: z
      .array(operationSchema)
      .max(200)
      .refine(rows => new Set(rows.map(row => row.id)).size === rows.length, '操作记录编号重复')
      .optional(),
    categoryCatalog: z
      .object({
        task: z.array(category).max(50000).default([]),
        event: z.array(category).max(50000).default([]),
        expense: z.array(category).max(50000).default([]),
        income: z.array(category).max(50000).default([]),
      })
      .default({ task: [], event: [], expense: [], income: [] }),
  })
  .strict()
  .superRefine((value, context) => {
    const ids = [
      ...value.tasks,
      ...value.events,
      ...value.transactions,
      ...value.workouts,
      ...value.exerciseCatalog,
      ...value.focusSessions,
      ...value.focusTemplates,
      ...(value.diaries ?? []),
    ].map(r => r.id);
    if (new Set(ids).size !== ids.length)
      context.addIssue({ code: 'custom', message: '记录编号重复' });
    // Each focusSessionSchema validates its stored intervals independently of wall time.
    // Availability belongs to create/change commands and the commit boundary, not backup parsing.
    if (
      new Set(value.exerciseCatalog.map(e => e.name.toLocaleLowerCase())).size !==
      value.exerciseCatalog.length
    )
      context.addIssue({ code: 'custom', message: '我的运动中已有同名项目' });
    const taskIds = new Set(value.tasks.map(t => t.id));
    if (value.events.some(e => e.taskId && !taskIds.has(e.taskId)))
      context.addIssue({ code: 'custom', message: '日程关联的任务不存在' });
    if (value.focusSessions.some(s => s.taskId && !taskIds.has(s.taskId)))
      context.addIssue({ code: 'custom', message: '专注关联的任务不存在' });
    if (
      [...value.focusSessions, ...value.focusTemplates].some(
        s => !value.focusCategories.includes(s.category),
      )
    )
      context.addIssue({ code: 'custom', message: '专注分类不存在' });
    for (const payment of value.tutoring.payments) {
      const transaction = value.transactions.find(t => t.id === payment.transactionId);
      if (
        !transaction ||
        transaction.kind !== 'income' ||
        transaction.amountCents !== payment.amountCents ||
        transaction.date !== payment.date
      )
        context.addIssue({ code: 'custom', message: '辅导收款与账本不一致，请从辅导档案更正收款' });
    }
    if (value.tasks.some(task => task.repeat && !task.due))
      context.addIssue({ code: 'custom', message: '重复任务需要截止日期' });
    if (value.tasks.some(task => task.repeat?.until && task.due && task.repeat.until < task.due))
      context.addIssue({ code: 'custom', message: '重复截止日期不能早于任务截止日期' });
  })
  .transform(value => ({
    ...value,
    categoryCatalog: {
      task: [
        ...new Set([...value.categoryCatalog.task, ...value.tasks.map(record => record.category)]),
      ],
      event: [
        ...new Set([
          ...value.categoryCatalog.event,
          ...value.events.map(record => record.category),
        ]),
      ],
      expense: [
        ...new Set([
          ...value.categoryCatalog.expense,
          ...value.transactions
            .filter(record => record.kind === 'expense')
            .map(record => record.category),
        ]),
      ],
      income: [
        ...new Set([
          ...value.categoryCatalog.income,
          ...value.transactions
            .filter(record => record.kind === 'income')
            .map(record => record.category),
        ]),
      ],
    },
  }));
export type Database = z.infer<typeof databaseSchema>;
export type RecordKind = 'task' | 'event' | 'transaction';
export type RecordValue = Task | Event | Transaction;
export const emptyDatabase = (): Database => ({
  version: 1,
  tasks: [],
  events: [],
  transactions: [],
  tutoring: emptyTutoring(),
  workouts: [],
  exerciseCatalog: defaultExerciseCatalog(),
  focusTemplates: [],
  focusSessions: [],
  focusCategories: [...defaultFocusCategories],
  categoryCatalog: { task: [], event: [], expense: [], income: [] },
});
export const cloneDatabase = (db: Database): Database => JSON.parse(JSON.stringify(db));
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function parseYuan(value: string): number {
  const normalized = value.trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(normalized)) throw new Error('金额须大于 0，最多保留两位小数');
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 99999999999)
    throw new Error('金额超出范围');
  return cents;
}
export const money = (cents: number) =>
  (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const schemas = { task: taskInput, event: eventInput, transaction: transactionInput };
export const tableNames = { task: 'tasks', event: 'events', transaction: 'transactions' } as const;
export function saveRecord(
  db: Database,
  kind: RecordKind,
  input: unknown,
  id?: string,
): { db: Database; record: RecordValue } {
  const parsed = schemas[kind].parse(input);
  const table = tableNames[kind];
  const old = id ? db[table].find(r => r.id === id) : undefined;
  if (id && !old) throw new Error('记录不存在，请刷新后重试');
  if (
    kind === 'event' &&
    'taskId' in parsed &&
    parsed.taskId &&
    !db.tasks.some(t => t.id === parsed.taskId)
  )
    throw new Error('关联的任务不存在');
  const now = new Date().toISOString();
  const record = {
    ...parsed,
    id: old?.id ?? newId(),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
  } as RecordValue;
  const next = {
    ...db,
    [table]: old ? db[table].map(r => (r.id === id ? record : r)) : [...db[table], record],
  };
  const categoryKind = kind === 'transaction' ? (record as Transaction).kind : kind;
  next.categoryCatalog = {
    ...db.categoryCatalog,
    [categoryKind]: [...new Set([...db.categoryCatalog[categoryKind], record.category])],
  };
  if (kind === 'task') {
    const task = record as Task;
    if (task.repeat && !task.due) throw new Error('请先填写重复任务的截止日期');
    if (
      task.repeat &&
      task.due &&
      old &&
      'status' in old &&
      old.status !== 'done' &&
      task.status === 'done' &&
      !next.tasks.some(t => t.repeatFrom === task.id)
    ) {
      let due = advanceOccurrence(task.due, task.repeat.frequency, 1, task.repeat.anchorDay);
      // Completing an overdue task schedules the next future occurrence, without a backlog flood.
      while (due <= localDay() && due < '9999-12-31')
        due = advanceOccurrence(due, task.repeat.frequency, 1, task.repeat.anchorDay);
      if (!task.repeat.until || due <= task.repeat.until)
        next.tasks = [
          ...next.tasks,
          {
            ...task,
            id: newId(),
            status: 'todo',
            due,
            repeatFrom: task.id,
            reminderAt: task.reminderAt ? shiftDateTime(task.reminderAt, task.due, due) : null,
            createdAt: now,
            updatedAt: now,
          },
        ];
    }
  }
  return { db: databaseSchema.parse(next), record };
}
export function recordInput(record: RecordValue) {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...input } = record;
  return input;
}
export function eventsOnDay(events: Event[], day: string) {
  return events
    .filter(e => e.start < `${offsetDay(day, 1)}T00:00` && e.end > `${day}T00:00`)
    .sort((a, b) => a.start.localeCompare(b.start));
}
export function conflictsFor(events: Event[], event: Event): Event[] {
  return events.filter(
    other => other.id !== event.id && other.start < event.end && other.end > event.start,
  );
}
