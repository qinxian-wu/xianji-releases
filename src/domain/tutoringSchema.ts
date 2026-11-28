import { z } from 'zod';

const text = z.string().trim().min(1, '请填写名称').max(160);
const note = z.string().max(8000).default('');
const cents = z.number().int().min(0).max(999999999);
const metadata = { id: z.string().min(1), createdAt: z.string(), updatedAt: z.string() };
export const tutoringDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(s => {
    const d = new Date(`${s}T12:00`);
    return (
      d.getFullYear() === +s.slice(0, 4) &&
      d.getMonth() + 1 === +s.slice(5, 7) &&
      d.getDate() === +s.slice(8)
    );
  }, '日期无效');
export const tutoringTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine(
    s =>
      tutoringDay.safeParse(s.slice(0, 10)).success && +s.slice(11, 13) < 24 && +s.slice(14) < 60,
    '时间无效',
  );
export const projectInput = z
  .object({
    title: text,
    student: text,
    organization: z.string().trim().max(160).default(''),
    category: z.enum(['课程辅导', '保研辅导', '竞赛辅导']),
    billingMode: z.enum(['hourly', 'manual']),
    hourlyRateCents: cents.nullable().default(null),
    status: z.enum(['active', 'archived']).default('active'),
    plan: note,
    note,
  })
  .strict();
export const projectSchema = projectInput.extend(metadata);
export const sessionFields = z
  .object({
    projectId: z.string().min(1),
    title: text,
    kind: z.enum(['lesson', 'milestone']).default('lesson'),
    start: tutoringTime.nullable().default(null),
    end: tutoringTime.nullable().default(null),
    due: tutoringDay.nullable().default(null),
    reminderAt: tutoringTime.nullable().default(null),
    status: z.enum(['planned', 'done', 'cancelled']).default('planned'),
    actualMinutes: z.number().int().min(1).max(100000).nullable().default(null),
    // Stored per entry; changing a project's price never reprices previous entries.
    hourlyRateCents: cents.nullable().default(null),
    expectedCents: cents.nullable().default(null),
    note,
  })
  .strict();
const sessionValid = (s: z.infer<typeof sessionFields>) =>
  (s.kind === 'milestone'
    ? s.start === null && s.end === null
    : (!!s.start && !!s.end && s.end > s.start) ||
      (s.status === 'done' &&
        s.start === null &&
        s.end === null &&
        s.due !== null &&
        s.reminderAt === null)) &&
  (s.status !== 'done' ||
    ((s.kind === 'milestone' || s.actualMinutes !== null) && s.expectedCents !== null));
export const sessionInput = sessionFields.refine(
  sessionValid,
  '结束时间须晚于开始；完成辅导时须填写实际分钟和预计费用',
);
export const sessionSchema = sessionFields
  .extend(metadata)
  .refine(sessionValid, '辅导时间、实际课时或预计费用无效');
export const paymentInput = z
  .object({ sessionId: z.string().min(1), amountCents: cents.positive(), date: tutoringDay, note })
  .strict();
export const paymentSchema = paymentInput.extend({ ...metadata, transactionId: z.string().min(1) });
export const defaultTutoringSources = ['研学长', '保研人', '自接单'];
export const emptyTutoring = () => ({
  version: 1 as const,
  sources: [...defaultTutoringSources],
  projects: [],
  sessions: [],
  payments: [],
});
export const tutoringSchema = z
  .object({
    version: z.literal(1),
    sources: z
      .array(text)
      .max(500)
      .default(() => [...defaultTutoringSources]),
    projects: z.array(projectSchema).max(50000),
    sessions: z.array(sessionSchema).max(50000),
    payments: z.array(paymentSchema).max(50000),
  })
  .strict()
  .superRefine((data, ctx) => {
    const ids = [...data.projects, ...data.sessions, ...data.payments].map(r => r.id);
    const invalid = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (new Set(ids).size !== ids.length) invalid('辅导记录编号重复');
    if (data.sessions.some(s => !data.projects.some(p => p.id === s.projectId)))
      invalid('辅导记录关联的档案不存在');
    if (new Set(data.payments.map(p => p.transactionId)).size !== data.payments.length)
      invalid('收款重复关联账目');
    for (const payment of data.payments) {
      if (!data.sessions.some(s => s.id === payment.sessionId && s.status === 'done'))
        invalid('只能给已完成的辅导记录收款');
    }
    for (const session of data.sessions) {
      const paid = data.payments
        .filter(p => p.sessionId === session.id)
        .reduce((n, p) => n + p.amountCents, 0);
      if (paid > (session.expectedCents ?? 0))
        invalid('累计收款不能超过预计费用，请先核实应收金额');
    }
  });
export type Tutoring = z.infer<typeof tutoringSchema>;
export type TutoringProject = z.infer<typeof projectSchema>;
export type TutoringSession = z.infer<typeof sessionSchema>;
