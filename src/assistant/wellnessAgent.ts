import { z } from 'zod';
import { databaseSchema, daySchema, localDay } from '../domain/domain';
import type { Database } from '../domain/domain';
import {
  exerciseCatalogInput,
  focusTemplateInput,
  exerciseInput,
  exerciseCategories,
  focusInput,
  workoutInput,
} from '../domain/wellnessSchema';
import { exerciseLibrary } from '../domain/exerciseLibrary';
import {
  saveExerciseCatalog,
  saveFocusTemplate,
  changeFocus,
  createFocus,
  focusSeconds,
  focusStatus,
  focusSummary,
  renameFocusCategory,
  saveWorkout,
} from '../domain/wellness';
import { ledgerRange } from '../domain/ledger';

export type WellnessKind =
  | 'exercise'
  | 'workout'
  | 'focus_session'
  | 'focus_category'
  | 'focus_template';
const query = z
  .object({
    search: z.string().max(160).default(''),
    dateFrom: daySchema.nullable().default(null),
    dateTo: daySchema.nullable().default(null),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
const summary = z
  .object({ day: daySchema, period: z.enum(['day', 'week', 'month', 'year']) })
  .strict();
const stripDefaults = (shape: z.ZodRawShape) =>
  Object.fromEntries(
    Object.entries(shape).map(([k, v]) => [k, v instanceof z.ZodDefault ? v.removeDefault() : v]),
  );
const workoutChanges = z
  .object({
    ...stripDefaults(workoutInput.shape),
    exercises: z
      .array(
        z
          .object(
            Object.fromEntries(
              Object.entries(exerciseInput.shape).map(([k, v]) => [
                k,
                v instanceof z.ZodDefault ? v.removeDefault().optional() : v,
              ]),
            ),
          )
          .strict(),
      )
      .min(1)
      .max(80),
  })
  .partial()
  .strict()
  .refine(v => Object.keys(v).length > 0, '修改内容不能为空');
const templateChanges = z
  .object(stripDefaults(focusTemplateInput.shape))
  .partial()
  .strict()
  .refine(v => Object.keys(v).length > 0, '修改内容不能为空');
const definitions: [string, string, z.ZodType][] = [
  [
    'query_exercises',
    '查询用户的我的运动目录。修改或移除目录项前必须查询真实编号；目录不等于训练记录。',
    z
      .object({
        search: z.string().default(''),
        category: z.enum(exerciseCategories).nullable().default(null),
      })
      .strict(),
  ],
  [
    'query_exercise_options',
    '按名称搜索可选运动参考目录。不会自动加入我的运动；选定后用create_exercise添加。',
    z.object({ search: z.string().min(1).max(160) }).strict(),
  ],
  [
    'create_exercise',
    '向我的运动添加一项常用或自定义运动，只添加目录，不代表完成训练。',
    exerciseCatalogInput,
  ],
  [
    'update_exercise',
    '编辑我的运动名称、分类或部位，不改动已有训练的历史名称和统计。先query_exercises核对id。',
    z
      .object({
        id: z.string(),
        changes: z
          .object(stripDefaults(exerciseCatalogInput.shape))
          .partial()
          .strict()
          .refine(v => Object.keys(v).length > 0, '修改内容不能为空'),
      })
      .strict(),
  ],
  ['query_workouts', '查询训练计划与已完成训练，修改或删除前查询真实编号。', query],
  [
    'create_workout',
    '记录训练或训练计划。每项运动填类别；sets为组数、reps为每组次数、weightKg为每次外部负重、minutes为该运动分钟、distanceKm公里。未知指标留null，不估算热量或虚构组次。durationMinutes为整次训练总时长。',
    workoutInput,
  ],
  [
    'update_workout',
    '修改训练，只传需要变化的字段；exercises会整体替换，先查询保留其他项目。',
    z.object({ id: z.string(), changes: workoutChanges }).strict(),
  ],
  ['query_fitness_summary', '按日周月年统计实际完成训练，不包含计划。', summary],
  ['query_focus_templates', '查询常用计时模板；模板不等于已开始计时。', z.object({}).strict()],
  [
    'create_focus_template',
    '保存常用计时模板，不开始倒计时，分类从已有分类选择。',
    focusTemplateInput,
  ],
  [
    'update_focus_template',
    '修改常用计时模板；先查询id，changes只传修改字段。',
    z.object({ id: z.string(), changes: templateChanges }).strict(),
  ],
  [
    'query_focus_categories',
    '查看专注的全部已有分类，未指定类别时从此列表按语义自动选择，不能擅自新增。',
    z.object({}).strict(),
  ],
  [
    'create_focus_category',
    '仅在用户明确要求新增分类时使用，零记录分类也持续保存。',
    z.object({ name: z.string().trim().min(1).max(30) }).strict(),
  ],
  [
    'update_focus_category',
    '分类更名，改为已有名称则合并，保留并更新关联计时记录。id为旧分类名称。',
    z.object({ id: z.string(), name: z.string().trim().min(1).max(30) }).strict(),
  ],
  [
    'query_focus_sessions',
    '查询专注计时，返回当前状态和已计时秒数；修改/停止/删除前查询真实编号。',
    query,
  ],
  [
    'create_focus_session',
    '开始或预约专注计时。必须知道时长。未指定开始时间时startAt=null，以本条用户消息发送时刻开始；指定时用带时区ISO时间。category从已有分类自动选，taskId可选。一次只能有一项进行/暂停/预约。计时结束不自动完成关联任务。',
    focusInput,
  ],
  [
    'update_focus_session',
    '暂停pause、继续resume、提前结束finish、取消cancel。取消保留实际计时记录；删除记录另走确认卡。先查询id。',
    z.object({ id: z.string(), action: z.enum(['pause', 'resume', 'finish', 'cancel']) }).strict(),
  ],
  [
    'query_focus_summary',
    '统计实际计时时长、完成次数和分类/任务分布，暂停不计，跨日裁剪，不把计划当成实际。',
    summary,
  ],
];
export const wellnessTools = definitions.map(([name, description, schema]) => {
  const { $schema: _schema, ...parameters } = z.toJSONSchema(schema, { io: 'input' });
  return { type: 'function' as const, function: { name, description, parameters } };
});
export const wellnessToolNames = new Set(definitions.map(d => d[0]));
export function executeWellnessTool(
  db: Database,
  name: string,
  raw: unknown,
  requestedAt = Date.now(),
): {
  db: Database;
  result: unknown;
  receipt?: { kind: WellnessKind; title: string; operation: 'create' | 'update'; category: string };
} {
  const definition = definitions.find(d => d[0] === name);
  if (!definition) throw Error('不支持此运动或专注操作');
  const a = definition[2].parse(raw) as Record<string, any>;
  const read = (result: unknown) => ({ db, result });
  if (name === 'query_focus_templates') return read({ records: db.focusTemplates });
  if (name === 'create_focus_template' || name === 'update_focus_template') {
    const old = db.focusTemplates.find(t => t.id === a.id);
    if (name === 'update_focus_template' && !old) throw Error('模板不存在');
    const { id: _id, createdAt: _at, updatedAt: _u, ...input } = old ?? {};
    const saved = saveFocusTemplate(
      db,
      name === 'create_focus_template' ? a : { ...input, ...a.changes },
      name === 'update_focus_template' ? a.id : undefined,
    );
    return {
      db: saved.db,
      result: { staged: true, record: saved.record },
      receipt: {
        kind: 'focus_template',
        title: saved.record.title,
        category: saved.record.category,
        operation: old ? 'update' : 'create',
      },
    };
  }
  if (name === 'query_exercises' || name === 'query_exercise_options') {
    const rows = (name === 'query_exercises' ? db.exerciseCatalog : exerciseLibrary).filter(
      e =>
        (!a.category || e.category === a.category) &&
        (!a.search || `${e.name} ${e.bodyPart}`.includes(a.search)),
    );
    return read({ total: rows.length, records: rows.slice(0, 100), truncated: rows.length > 100 });
  }
  if (name === 'create_exercise' || name === 'update_exercise') {
    const old = db.exerciseCatalog.find(e => e.id === a.id);
    if (name === 'update_exercise' && !old) throw Error('运动项目不存在');
    const { id: _id, ...input } = old ?? {};
    const saved = saveExerciseCatalog(
      db,
      name === 'create_exercise' ? a : { ...input, ...a.changes },
      name === 'update_exercise' ? a.id : undefined,
    );
    return {
      db: saved.db,
      result: { staged: true, record: saved.record },
      receipt: {
        kind: 'exercise',
        title: saved.record.name,
        category: saved.record.category,
        operation: old ? 'update' : 'create',
      },
    };
  }
  if (name === 'query_focus_categories')
    return read({
      records: db.focusCategories.map(c => ({ id: c, title: c })),
      categories: db.focusCategories,
    });
  if (name === 'query_workouts' || name === 'query_focus_sessions') {
    const rows = (name === 'query_workouts' ? db.workouts : db.focusSessions).filter(r => {
      const date = 'date' in r ? r.date : localDay(new Date(r.segments[0].start));
      return (
        (!a.search || `${r.title} ${r.note}`.includes(a.search)) &&
        (!a.dateFrom || date >= a.dateFrom) &&
        (!a.dateTo || date <= a.dateTo)
      );
    });
    return read({
      total: rows.length,
      truncated: rows.length > a.limit,
      records: rows
        .slice(-a.limit)
        .reverse()
        .map(r =>
          'segments' in r
            ? { ...r, effectiveStatus: focusStatus(r), actualSeconds: focusSeconds(r) }
            : r,
        ),
    });
  }
  if (name.endsWith('_summary')) {
    const { start, end } = ledgerRange(a.day, a.period);
    if (name === 'query_focus_summary') {
      const { rows: _rows, ...totals } = focusSummary(db, start, end);
      return read({ start, end, ...totals });
    }
    const rows = db.workouts.filter(r => r.status === 'done' && r.date >= start && r.date <= end);
    return read({
      start,
      end,
      count: rows.length,
      recordedMinutes: rows.reduce((n, r) => n + (r.durationMinutes ?? 0), 0),
      distanceKm: rows.flatMap(r => r.exercises).reduce((n, e) => n + (e.distanceKm ?? 0), 0),
      note: '只累计填写过的指标；未知时长不作估计',
    });
  }
  if (name === 'create_focus_category' || name === 'update_focus_category') {
    const next =
      name === 'create_focus_category'
        ? databaseSchema.parse({
            ...db,
            focusCategories: [...new Set([...db.focusCategories, a.name])],
          })
        : renameFocusCategory(db, a.id, a.name);
    return {
      db: next,
      result: { staged: true, record: { id: a.name, title: a.name } },
      receipt: {
        kind: 'focus_category',
        title: a.name,
        category: a.name,
        operation: name.startsWith('create') ? 'create' : 'update',
      },
    };
  }
  if (name === 'create_workout' || name === 'update_workout') {
    const old = db.workouts.find(r => r.id === a.id);
    if (name === 'update_workout' && !old) throw Error('训练记录不存在');
    const { id: _id, createdAt: _at, updatedAt: _updated, ...input } = old ?? {};
    const saved = saveWorkout(
      db,
      name === 'create_workout' ? a : { ...input, ...a.changes },
      name === 'update_workout' ? a.id : undefined,
    );
    return {
      db: saved.db,
      result: { staged: true, record: saved.record },
      receipt: {
        kind: 'workout',
        title: saved.record.title,
        operation: old ? 'update' : 'create',
        category: saved.record.exercises
          .map(e => e.category)
          .filter((v, i, all) => all.indexOf(v) === i)
          .join('、'),
      },
    };
  }
  const saved =
    name === 'create_focus_session'
      ? createFocus(db, a, requestedAt)
      : changeFocus(db, a.id, a.action);
  return {
    db: saved.db,
    result: {
      staged: true,
      record: saved.record,
      status: focusStatus(saved.record),
      note: '通知取决于本机权限；计时不会自动完成普通任务',
    },
    receipt: {
      kind: 'focus_session',
      title: saved.record.title,
      operation: name.startsWith('create') ? 'create' : 'update',
      category: saved.record.category,
    },
  };
}
export const wellnessPrompt =
  '\n健身：我的运动是可增删改的个人目录，query_exercises查询，create_exercise添加，update_exercise编辑，删除目录项走确认卡kind=exercise，均不改历史训练。可选参考库用query_exercise_options搜索，不把全部项目自动加入。用户说添加/编辑运动项目时区分目录与实际训练，不擅自记一次训练。自定义名称也能直接记录训练。区别计划planned与实际done，未知时长、组次、重量留空，不编造热量。专注：用户说背单词50分钟/做卷子计时属于focus；只记一般待办不要擅自开始计时。未说开始时间，startAt=null从本条消息时刻开始，不询问几点开始。未说分类，从已有专注分类按语义自动选；新增类别需明确要求。先query_focus_categories；查询和修改计时用query_focus_sessions/update_focus_session。暂停、继续、提前结束、取消都可执行；删除才需确认。结束计时不表示普通任务完成，除非用户同时明确要求完成任务。手机通知和亮屏权限只能由用户授权，音乐由专注页手动播放。';
