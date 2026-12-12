import { z } from 'zod';
import { daySchema } from '../domain/domain';
import type { Database } from '../domain/domain';
import {
  exerciseCatalogInput,
  exerciseInput,
  exerciseCategories,
  workoutInput,
} from '../domain/wellnessSchema';
import { exerciseLibrary } from '../domain/exerciseLibrary';
import { saveExerciseCatalog, saveWorkout } from '../domain/wellness';
import { ledgerRange } from '../domain/ledger';

// Receipt types also cover history imported from earlier versions.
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
  _requestedAt = Date.now(),
): {
  db: Database;
  result: unknown;
  receipt?: { kind: WellnessKind; title: string; operation: 'create' | 'update'; category: string };
} {
  const definition = definitions.find(d => d[0] === name);
  if (!definition) throw Error('不支持此运动操作');
  const a = definition[2].parse(raw) as Record<string, any>;
  const read = (result: unknown) => ({ db, result });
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
  if (name === 'query_workouts') {
    const rows = db.workouts.filter(r => {
      const date = r.date;
      return (
        (!a.search || `${r.title} ${r.note}`.includes(a.search)) &&
        (!a.dateFrom || date >= a.dateFrom) &&
        (!a.dateTo || date <= a.dateTo)
      );
    });
    return read({
      total: rows.length,
      truncated: rows.length > a.limit,
      records: rows.slice(-a.limit).reverse(),
    });
  }
  if (name.endsWith('_summary')) {
    const { start, end } = ledgerRange(a.day, a.period);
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
  throw Error('不支持此运动操作');
}
export const wellnessPrompt =
  '\n健身：我的运动是可增删改的个人目录，query_exercises查询，create_exercise添加，update_exercise编辑，删除目录项走确认卡kind=exercise，均不改历史训练。可选参考库用query_exercise_options搜索，不把全部项目自动加入。用户说添加/编辑运动项目时区分目录与实际训练，不擅自记一次训练。自定义名称也能直接记录训练。区别计划planned与实际done，未知时长、组次、重量留空，不编造热量。';
