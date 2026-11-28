import { z } from 'zod';

const name = z.string().trim().min(1).max(160),
  category = z.string().trim().min(1).max(30);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(s => {
    const d = new Date(s + 'T12:00');
    return (
      !isNaN(+d) &&
      d.getFullYear() === +s.slice(0, 4) &&
      d.getMonth() + 1 === +s.slice(5, 7) &&
      d.getDate() === +s.slice(8)
    );
  }, '日期无效');
const positive = (max: number) => z.number().positive().max(max).nullable().default(null);
export const exerciseCategories = [
  '力量训练',
  '自重与核心',
  '有氧训练',
  '拉伸与活动度',
  '瑜伽与普拉提',
  '球类',
  '户外运动',
  '水上运动',
  '搏击',
  '舞蹈',
  '其他运动',
] as const;
export const exerciseInput = z
  .object({
    name,
    category: z.enum(exerciseCategories),
    sets: z.number().int().positive().max(100).nullable().default(null),
    reps: z.number().int().positive().max(10000).nullable().default(null),
    weightKg: positive(2000),
    minutes: positive(1440),
    distanceKm: positive(1000),
  })
  .strict();
export const workoutInput = z
  .object({
    title: name,
    date: day,
    status: z.enum(['planned', 'done']).default('done'),
    durationMinutes: positive(1440),
    note: z.string().max(2000).default(''),
    exercises: z.array(exerciseInput).min(1).max(80),
  })
  .strict();
const metadata = {
  id: z.string().min(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
};
export const exerciseCatalogInput = z
  .object({
    name,
    category: z.enum(exerciseCategories),
    bodyPart: z.string().trim().max(30).default('自定义'),
  })
  .strict();
export const exerciseCatalogSchema = exerciseCatalogInput.extend({ id: z.string().min(1) });
export type ExerciseCatalogEntry = z.infer<typeof exerciseCatalogSchema>;
export const workoutSchema = workoutInput.extend(metadata);
export type Workout = z.infer<typeof workoutSchema>;
export type Exercise = z.infer<typeof exerciseInput>;
export const defaultFocusCategories = [
  '背单词',
  '刷题',
  '阅读',
  '课程学习',
  '复习',
  '写作',
  '编程',
  '工作',
  '其他学习',
  '其他',
];
export const focusCategorySchema = z
  .array(category)
  .min(1)
  .max(500)
  .refine(v => new Set(v).size === v.length, '专注分类重复');
export const focusInput = z
  .object({
    title: name,
    category,
    durationMinutes: z.number().positive().max(1440),
    startAt: z.string().datetime({ offset: true }).nullable().default(null),
    taskId: z.string().nullable().default(null),
    note: z.string().max(2000).default(''),
  })
  .strict();
export const focusSessionSchema = z
  .object({
    ...metadata,
    title: name,
    category,
    note: z.string().max(2000),
    taskId: z.string().nullable(),
    targetSeconds: z.number().positive().max(86400),
    status: z.enum(['active', 'paused', 'done', 'cancelled']),
    segments: z
      .array(
        z
          .object({ start: z.string().datetime(), end: z.string().datetime() })
          .strict()
          .refine(s => s.end >= s.start, '计时时段无效'),
      )
      .min(1)
      .max(1000),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.segments.some((v, i) => i > 0 && v.start < s.segments[i - 1].end))
      ctx.addIssue({ code: 'custom', message: '计时时段重叠' });
    const seconds = s.segments.reduce(
      (n, v) => n + (Date.parse(v.end) - Date.parse(v.start)) / 1000,
      0,
    );
    if (seconds > s.targetSeconds + 0.01)
      ctx.addIssue({ code: 'custom', message: '计时时段超过计划时长' });
  });
export type FocusSession = z.infer<typeof focusSessionSchema>;

export const focusTemplateInput = z
  .object({
    title: name,
    category,
    durationMinutes: z.number().positive().max(1440),
    note: z.string().max(2000).default(''),
  })
  .strict();
export const focusTemplateSchema = focusTemplateInput.extend(metadata);
export type FocusTemplate = z.infer<typeof focusTemplateSchema>;
