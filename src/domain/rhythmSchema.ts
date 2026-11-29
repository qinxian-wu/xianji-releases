import { diaryLimits } from './diaryLimits';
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
export const diaryPersonaSchema = z
  .object({
    id,
    name: z.string().trim().min(1, '请填写性格名称').max(40, '性格名称最多 40 字'),
    tagline: z.string().trim().max(80).default(''),
    personality: z.string().trim().min(1, '请填写性格设定').max(2000),
    scenario: z.string().trim().max(1000).default(''),
    firstMessage: z.string().trim().max(1000).default(''),
    exampleDialogue: z.string().trim().max(4000).default(''),
    postHistoryRule: z.string().trim().max(600).default(''),
    builtIn: z.boolean().default(false),
  })
  .strict();
export const diaryFidelity = z.enum(['verbatim', 'natural', 'concise']);
export const diaryWritingRulesSchema = z
  .object({
    fidelity: diaryFidelity.default('verbatim'),
    preserveCatchphrases: z.boolean().default(true),
    avoidPreaching: z.boolean().default(true),
    useStyleSamples: z.boolean().default(true),
    usePersonalRules: z.boolean().default(true),
    customRules: z.array(z.string().trim().min(1).max(240)).max(20).default([]),
    styleMemories: z.array(z.string().trim().min(1).max(240)).max(20).default([]),
  })
  .strict();
export const diaryFragmentSchema = z
  .object({
    id,
    date: tutoringDay,
    at: z.string(),
    text: z.string().trim().min(1).max(diaryLimits.fragment, '每条随手记最多 4000 字'),
    moodHint: z.number().int().min(1).max(5).optional(),
    usedInDiaryId: z.string().max(100).optional(),
  })
  .strict();
export const diaryChargeSchema = z
  .object({
    usage: z
      .object({
        input: z.number().int().nonnegative(),
        output: z.number().int().nonnegative(),
        cached: z.number().int().nonnegative().nullable(),
      })
      .nullable(),
    min: z.number().nonnegative().nullable(),
    max: z.number().nonnegative().nullable(),
    currency: z.enum(['CNY', 'USD']),
    note: z.string().max(200),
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
    personaId: z.string().max(100).optional(),
    personaName: z.string().max(40).optional(),
    charge: diaryChargeSchema.optional(),
    charges: z.array(diaryChargeSchema).max(4).optional(),
  })
  .strict();
export const diaryCapturedNoteSchema = z
  .object({
    id,
    text: z.string().trim().min(1).max(diaryLimits.capturedNote),
    sourceMessageId: z.string().max(100).optional(),
    at: z.string(),
  })
  .strict();
export const diaryDraftSessionSchema = z
  .object({
    id,
    kind: z.enum(['diary', 'idea']).optional(),
    date: tutoringDay,
    personaId: z.string().min(1).max(100),
    messages: z.array(diaryMessageSchema).max(diaryLimits.messages).default([]),
    capturedNotes: z.array(diaryCapturedNoteSchema).max(diaryLimits.capturedNotes).default([]),
    charges: z.array(diaryChargeSchema).max(100).optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export const diaryIdeaStatus = z.enum(['spark', 'exploring', 'parked', 'done']);
export const diaryIdeaSchema = z
  .object({
    id,
    title: z.string().trim().min(1, '请填写灵感标题').max(100, '标题最多 100 字'),
    content: z.string().trim().min(1, '请填写灵感内容').max(20000),
    tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
    status: diaryIdeaStatus.default('spark'),
    personaId: z.string().max(100).optional(),
    sourceDate: tutoringDay.optional(),
    chatHistory: z.array(diaryMessageSchema).max(500).default([]),
    charges: z.array(diaryChargeSchema).max(100).optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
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
    activePersonaId: z.string().max(100).optional(),
    diaryPersonas: z.array(diaryPersonaSchema).max(40).optional(),
    diaryWritingRules: diaryWritingRulesSchema.optional(),
    diaryFragments: z
      .array(diaryFragmentSchema)
      .max(diaryLimits.fragments, '随手记已达 8000 条，请先整理或导出')
      .optional(),
    diaryDraftSessions: z.array(diaryDraftSessionSchema).max(200).optional(),
    diaryIdeas: z.array(diaryIdeaSchema).max(2000).optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    for (const rows of [
      r.anchors,
      r.entries,
      r.careItems,
      r.avoidItems,
      r.diaryPersonas ?? [],
      r.diaryFragments ?? [],
      r.diaryDraftSessions ?? [],
      r.diaryIdeas ?? [],
    ])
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
export const diarySchema = z
  .object({
    id,
    date: tutoringDay,
    content: z.string().trim().min(1).max(diaryLimits.content),
    moodScore: z.number().int().min(1).max(5),
    tags: z.array(z.string().trim().min(1).max(30)).max(20),
    dailySnapshot: dailySnapshotSchema,
    aiSummary: z.string().max(1000).default(''),
    aiKeyEvents: z.array(z.string().max(100)).max(20).default([]),
    summaryFor: z.string().max(100).default(''),
    chatHistory: z.array(diaryMessageSchema).max(diaryLimits.messages).default([]),
    mode: z.enum(['solo', 'dialogue', 'mixed']).optional(),
    personaId: z.string().max(100).optional(),
    sourceFragments: z.array(z.string().max(100)).max(diaryLimits.sourceFragments).optional(),
    charges: z.array(diaryChargeSchema).max(200).optional(),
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
export type DiaryPersona = z.infer<typeof diaryPersonaSchema>;
export type DiaryFidelity = z.infer<typeof diaryFidelity>;
export type DiaryWritingRules = z.infer<typeof diaryWritingRulesSchema>;
export type DiaryFragment = z.infer<typeof diaryFragmentSchema>;
export type DiaryCharge = z.infer<typeof diaryChargeSchema>;
export type DiaryCapturedNote = z.infer<typeof diaryCapturedNoteSchema>;
export type DiaryDraftSession = z.infer<typeof diaryDraftSessionSchema>;
export type DiaryIdeaStatus = z.infer<typeof diaryIdeaStatus>;
export type DiaryIdea = z.infer<typeof diaryIdeaSchema>;
