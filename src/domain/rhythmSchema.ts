import { z } from 'zod';
import { tutoringDay } from './tutoringSchema';

const id = z.string().min(1).max(100);
const title = z.string().trim().min(1).max(300);
const cents = z.number().int().min(0).max(999999999);
export const rhythmKind = z.enum(['quiet', 'light', 'earning']);
export const blockCategory = z.enum(['anchor', 'work', 'restore', 'daily']);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const rhythmBlockSchema = z
  .object({
    id,
    start: time,
    end: time,
    title,
    hint: z.string().max(1000),
    category: blockCategory,
    done: z.boolean().default(false),
  })
  .strict()
  .refine(b => b.end > b.start, '结束时间须晚于开始时间');
export const rhythmDaySchema = z
  .object({
    date: tutoringDay,
    kind: rhythmKind,
    blocks: z.array(rhythmBlockSchema).max(100),
  })
  .strict();
export const anchorSchema = z
  .object({
    id,
    text: z.string().trim().min(1).max(1000),
    color: z.enum(['yellow', 'sage', 'peach', 'lilac']),
    enabled: z.boolean(),
  })
  .strict();
const checkItem = z.object({ id, title, hint: z.string().max(1000) }).strict();
export const rhythmSchema = z
  .object({
    id: z.literal('rhythm'),
    version: z.literal(1),
    anchors: z.array(anchorSchema).max(100),
    popup: z.enum(['always', 'daily', 'off']),
    lastPopupDay: z.string().default(''),
    budget: z
      .object({
        rent: cents,
        utilities: cents,
        food: cents,
        shopping: cents,
        hourlyRate: cents.positive(),
        safety: cents.positive(),
        prepRatio: z.union([z.literal(0.5), z.literal(1), z.literal(2)]),
      })
      .strict()
      .refine(
        b => b.safety >= b.rent + b.utilities + b.food + b.shopping,
        '安全线不能低于止血平衡线',
      ),
    entries: z
      .array(
        z
          .object({
            id,
            transactionId: id,
            minutes: z.number().int().min(0).max(1440),
            type: z.enum(['lesson', 'income', 'extra']),
            createdAt: z.string().datetime(),
          })
          .strict(),
      )
      .max(50000),
    monthResets: z.array(z.object({ day: tutoringDay, at: z.string().datetime() })).max(1000),
    weekResets: z.array(z.object({ day: tutoringDay, at: z.string().datetime() })).max(1000),
    days: z.array(rhythmDaySchema).max(20000),
    careItems: z.array(checkItem).max(100),
    avoidItems: z.array(checkItem).max(100),
    checks: z.array(z.object({ date: tutoringDay, ids: z.array(id).max(200) }).strict()).max(20000),
    meditation: z
      .object({
        minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
        keepAwake: z.boolean(),
        vibrate: z.boolean(),
        session: z
          .object({
            id,
            startedAt: z.number().int(),
            endsAt: z.number().int(),
            status: z.enum(['active', 'done', 'cancelled']),
          })
          .nullable(),
        completedIds: z.array(id).max(20000),
      })
      .strict(),
    diaryPrivacy: z.boolean(),
    autoSummary: z.boolean(),
  })
  .strict()
  .superRefine((r, ctx) => {
    for (const rows of [r.anchors, r.entries, r.careItems, r.avoidItems])
      if (new Set(rows.map(x => x.id)).size !== rows.length)
        ctx.addIssue({ code: 'custom', message: '节律记录编号重复' });
    for (const rows of [r.days, r.checks])
      if (new Set(rows.map(x => x.date)).size !== rows.length)
        ctx.addIssue({ code: 'custom', message: '每日记录日期重复' });
    for (const day of r.days)
      if (new Set(day.blocks.map(x => x.id)).size !== day.blocks.length)
        ctx.addIssue({ code: 'custom', message: '日程块编号重复' });
    if (
      new Set([...r.careItems, ...r.avoidItems].map(x => x.id)).size !==
      r.careItems.length + r.avoidItems.length
    )
      ctx.addIssue({ code: 'custom', message: '清单项目编号重复' });
    if (new Set(r.entries.map(x => x.transactionId)).size !== r.entries.length)
      ctx.addIssue({ code: 'custom', message: '重复关联账目' });
  });
export const dailySnapshotSchema = z
  .object({
    date: tutoringDay,
    kind: rhythmKind,
    weekHours: z.number().nonnegative(),
    careCompleted: z.array(z.string()).max(200),
    netCents: z.number().int(),
    balanceCents: cents,
    progress: z.number(),
    overloaded: z.boolean(),
    capturedAt: z.string(),
  })
  .strict();
export const diaryMessageSchema = z
  .object({
    id,
    role: z.enum(['user', 'assistant']),
    content: z.string().max(50000),
    at: z.string(),
    status: z.enum(['complete', 'interrupted']).default('complete'),
    references: z
      .array(z.object({ id, date: tutoringDay }))
      .max(200)
      .default([]),
  })
  .strict();
export const diarySchema = z
  .object({
    id,
    date: tutoringDay,
    content: z.string().trim().min(1).max(50000),
    moodScore: z.number().int().min(1).max(5),
    tags: z.array(z.string().trim().min(1).max(30)).max(20),
    dailySnapshot: dailySnapshotSchema,
    aiSummary: z.string().max(1000).default(''),
    aiKeyEvents: z.array(z.string().max(100)).max(20).default([]),
    summaryFor: z.string().max(100).default(''),
    chatHistory: z.array(diaryMessageSchema).max(1000).default([]),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export type Rhythm = z.infer<typeof rhythmSchema>;
export type RhythmDay = z.infer<typeof rhythmDaySchema>;
export type RhythmBlock = z.infer<typeof rhythmBlockSchema>;
export type RhythmKind = z.infer<typeof rhythmKind>;
export type Diary = z.infer<typeof diarySchema>;
export type DiaryMessage = z.infer<typeof diaryMessageSchema>;
