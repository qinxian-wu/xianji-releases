import { z } from 'zod';
import { databaseSchema, money } from '../domain/domain';
import type { Database } from '../domain/domain';
import type { ActionReceipt } from './agent';
import { renameTutoringSource, tutoringSources } from '../domain/tutoringSources';
import { paymentInput, projectInput, sessionFields, tutoringDay } from '../domain/tutoringSchema';
import {
  completeSession,
  periodRange,
  projectInputOf,
  receivePayment,
  saveProject,
  saveSession,
  sessionInputOf,
  tutoringTotals,
  updatePayment,
  voidPayment,
} from '../domain/tutoring';

const changes = (shape: z.ZodRawShape) =>
  z
    .object(
      Object.fromEntries(
        Object.entries(shape).map(([k, v]) => [
          k,
          v instanceof z.ZodDefault ? v.removeDefault() : v,
        ]),
      ),
    )
    .partial()
    .strict()
    .refine(v => Object.keys(v).length > 0, '修改内容不能为空');
const update = (shape: z.ZodRawShape) =>
  z.object({ id: z.string().min(1), changes: changes(shape) }).strict();
const query = z
  .object({
    kind: z.enum(['tutoring_project', 'tutoring_session', 'tutoring_payment']),
    search: z.string().max(160).optional(),
    projectId: z.string().optional(),
    dateFrom: tutoringDay.optional(),
    dateTo: tutoringDay.optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine(q => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo, '起止日期顺序有误');
const definitions = [
  [
    'query_tutoring',
    '查询辅导档案、事项或收款。先查档案得到 id，再查其事项。收款按到账日期筛选，事项按上课日期或截止日筛选。金额为分。',
    query,
  ],
  [
    'query_tutoring_sources',
    '查看全部接单来源分类（包括无档案的自定义分类）。',
    z.object({}).strict(),
  ],
  [
    'create_tutoring_source',
    '新增自定义接单来源分类；已有同名分类时复用。',
    z.object({ name: z.string().trim().min(1).max(160) }).strict(),
  ],
  [
    'update_tutoring_source',
    '改名或合并接单来源，必须先 query_tutoring_sources，id为返回的原名称。新名称已存在时合并，关联档案同步改名，课时/收款/账目不变。删除未使用来源用 request_delete_records 的 tutoring_source，用户另行确认；仍在使用的来源不能直接删除。',
    z
      .object({
        id: z.string().min(1),
        changes: z.object({ name: z.string().trim().min(1).max(160) }).strict(),
      })
      .strict(),
  ],
  [
    'create_tutoring_project',
    '建立长期辅导档案，包含学生、机构/自接单、课程/保研/竞赛、计划与收费。课程一对一可按小时收费；未提供单价填 null，不能猜测。',
    projectInput,
  ],
  [
    'update_tutoring_project',
    '仅修改用户指定的档案字段；须先查询。档案调价不改变历史事项的单价、应收或到账。',
    update(projectInput.shape),
  ],
  [
    'create_tutoring_session',
    '在已查询档案下添加一节课或辅导任务。计划中的lesson需要起止时间；补录已完成课时仅知道日期和实际分钟时，start/end均为null、due=上课日期、status=done、reminderAt=null，禁止猜起止时间。milestone起止均为null，可填写due。用户明确已完成且给出费用（或实际分钟和本次单价）即已授权登记，不再要求回复确认；课程需要 actualMinutes。每次保留 hourlyRateCents 单价快照；首次或单次优惠填本次单价，不能为此改低整个档案的长期单价。',
    sessionFields,
  ],
  [
    'update_tutoring_session',
    '修改已查询的辅导事项、课时、进度或预计费用，只传变化字段；标记完成不会自动收款。',
    update(sessionFields.shape),
  ],
  [
    'complete_tutoring_session',
    '确认已查询事项完成。课程传实际分钟，未指定过应收时程序使用本次单价快照精确计算；已有明确预计费用保持不变，用户指定新费用可传 expectedCents 覆盖。非课程任务需要明确预计费用。不产生实际收入。',
    z
      .object({
        id: z.string().min(1),
        actualMinutes: z.number().int().min(1).max(100000).optional(),
        expectedCents: z.number().int().min(0).max(999999999).optional(),
        note: z.string().max(8000).optional(),
      })
      .strict(),
  ],
  [
    'create_tutoring_payment',
    '用户明确表示已收到款才可调用；必须先查询已完成事项。收款自动生成一条账本收入，禁止再次 create_transaction 重复入账。可以分次收款，累计不得超过应收。',
    paymentInput,
  ],
  [
    'update_tutoring_payment',
    '更正已查询收款的金额、到账日期或备注，同时更正对应账本，不能修改关联事项。',
    update({
      amountCents: paymentInput.shape.amountCents,
      date: paymentInput.shape.date,
      note: paymentInput.shape.note,
    }),
  ],
  [
    'void_tutoring_payment',
    '只在用户明确要求撤销一笔错误收款时调用，须先查询该笔收款。只生成确认清单，应用在用户额外确认后才撤销到账和对应账目，事项恢复待收。',
    z.object({ id: z.string().min(1) }).strict(),
  ],
  [
    'query_income_summary',
    '查询日/周/月/年实际收入（全部收入及其中辅导收入），按到账日期统计。周一到周日；返回明确起止日期和全时期辅导待收。anchor 为统计日期。',
    z.object({ period: z.enum(['day', 'week', 'month', 'year']), anchor: tutoringDay }).strict(),
  ],
] as const;
export const tutoringTools = definitions.map(([name, description, schema]) => {
  const { $schema: _schema, ...parameters } = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
  });
  return { type: 'function', function: { name, description, parameters } };
});
export type TutoringReceiptKind =
  | 'tutoring_project'
  | 'tutoring_session'
  | 'tutoring_payment'
  | 'tutoring_source';
export function executeTutoringTool(
  db: Database,
  name: string,
  raw: unknown,
  ledgerEnabled = true,
): { db: Database; result: unknown; receipt?: ActionReceipt } {
  if (name === 'query_tutoring_sources') {
    z.object({}).strict().parse(raw);
    return { db, result: { sources: tutoringSources(db) } };
  }
  if (name === 'update_tutoring_source') {
    const args = z
      .object({
        id: z.string().min(1),
        changes: z.object({ name: z.string().trim().min(1).max(160) }).strict(),
      })
      .strict()
      .parse(raw);
    const next = renameTutoringSource(db, args.id, args.changes.name);
    return {
      db: next,
      result: {
        staged: true,
        record: { id: args.changes.name, title: args.changes.name },
        affectedProjects: db.tutoring.projects.filter(p => p.organization === args.id).length,
      },
      receipt: {
        kind: 'tutoring_source',
        operation: 'update',
        title: `${args.id} → ${args.changes.name}`,
        category: '接单来源',
      },
    };
  }
  if (name === 'create_tutoring_source') {
    const { name: source } = z
      .object({ name: z.string().trim().min(1).max(160) })
      .strict()
      .parse(raw);
    return {
      db: databaseSchema.parse({
        ...db,
        tutoring: { ...db.tutoring, sources: [...new Set([...db.tutoring.sources, source])] },
      }),
      result: { staged: true, record: { id: source, title: source } },
      receipt: {
        kind: 'tutoring_source',
        operation: 'create',
        title: source,
        category: '接单来源',
      },
    };
  }
  if (name === 'complete_tutoring_session') {
    const schema = definitions.find(([n]) => n === name)![2];
    const { id, ...changes } = schema.parse(raw) as {
      id: string;
      actualMinutes?: number;
      expectedCents?: number;
      note?: string;
    };
    const saved = completeSession(db, id, changes);
    return {
      db: saved.db,
      result: { staged: true, record: saved.record },
      receipt: {
        kind: 'tutoring_session',
        operation: 'update',
        title: `${saved.record.title} · 预计 ¥${money(saved.record.expectedCents!)}`,
        category: '已完成，待收款',
      },
    };
  }
  if (name === 'query_income_summary') {
    const q = z
      .object({ period: z.enum(['day', 'week', 'month', 'year']), anchor: tutoringDay })
      .strict()
      .parse(raw);
    const range = periodRange(q.anchor, q.period);
    return {
      db,
      result: {
        ...range,
        unit: '分',
        incomeCents: (ledgerEnabled
          ? db.transactions
          : db.transactions.filter(t => db.tutoring.payments.some(p => p.transactionId === t.id))
        )
          .filter(t => t.kind === 'income' && t.date >= range.from && t.date <= range.to)
          .reduce((n, t) => n + t.amountCents, 0),
        tutoringIncomeCents: db.tutoring.payments
          .filter(p => p.date >= range.from && p.date <= range.to)
          .reduce((n, p) => n + p.amountCents, 0),
        allTimeTutoring: tutoringTotals(db.tutoring),
      },
    };
  }
  if (name === 'void_tutoring_payment') {
    const { id } = z
      .object({ id: z.string().min(1) })
      .strict()
      .parse(raw);
    const next = voidPayment(db, id);
    return {
      db: next,
      result: { staged: true, id },
      receipt: {
        kind: 'tutoring_payment',
        operation: 'update',
        title: '已撤销错误收款并更正账本',
        category: '辅导收入',
      },
    };
  }
  if (name === 'query_tutoring') {
    const q = query.parse(raw);
    const sessions = db.tutoring.sessions.filter(s => !q.projectId || s.projectId === q.projectId);
    const rows =
      q.kind === 'tutoring_project'
        ? db.tutoring.projects
        : q.kind === 'tutoring_session'
          ? sessions
          : db.tutoring.payments.filter(p => sessions.some(s => s.id === p.sessionId));
    const filtered = rows.filter(r => {
      if (q.kind === 'tutoring_project' && q.projectId && r.id !== q.projectId) return false;
      if (q.search && !JSON.stringify(r).toLowerCase().includes(q.search.toLowerCase()))
        return false;
      const date = 'date' in r ? r.date : 'start' in r ? (r.start?.slice(0, 10) ?? r.due) : null;
      return (
        (!q.dateFrom || (!!date && date >= q.dateFrom)) &&
        (!q.dateTo || (!!date && date <= q.dateTo))
      );
    });
    const records = filtered.slice(0, q.limit).map(r => {
      if (!('expectedCents' in r)) return r;
      const receivedCents = db.tutoring.payments
        .filter(p => p.sessionId === r.id)
        .reduce((n, p) => n + p.amountCents, 0);
      return {
        ...r,
        receivedCents,
        outstandingCents: r.status === 'done' ? (r.expectedCents ?? 0) - receivedCents : 0,
      };
    });
    return {
      db,
      result: {
        records,
        total: filtered.length,
        truncated: filtered.length > q.limit,
        allTimeTotals: tutoringTotals(db.tutoring, q.projectId),
        ...(q.kind === 'tutoring_payment'
          ? {
              receivedCents: filtered.reduce(
                (n, r) => n + ('amountCents' in r ? r.amountCents : 0),
                0,
              ),
            }
          : {}),
      },
    };
  }
  const item = definitions.find(([tool]) => tool === name);
  if (!item) throw Error('不支持此辅导操作');
  const args = item[2].parse(raw) as Record<string, unknown>;
  const operation = name.startsWith('update_') ? 'update' : 'create';
  const kind = name.replace(/^(create|update)_/, '') as TutoringReceiptKind;
  if (kind === 'tutoring_project') {
    const old =
      operation === 'update' ? db.tutoring.projects.find(p => p.id === args.id) : undefined;
    if (operation === 'update' && !old) throw Error('档案不存在');
    const saved = saveProject(
      db,
      old ? { ...projectInputOf(old), ...(args.changes as object) } : args,
      old?.id,
    );
    return {
      db: saved.db,
      result: { staged: true, record: saved.record },
      receipt: { kind, operation, title: saved.record.title, category: saved.record.category },
    };
  }
  if (kind === 'tutoring_session') {
    const old =
      operation === 'update' ? db.tutoring.sessions.find(s => s.id === args.id) : undefined;
    if (operation === 'update' && !old) throw Error('事项不存在');
    const project = db.tutoring.projects.find(p => p.id === args.projectId);
    const original = raw as Record<string, unknown>;
    const saved = saveSession(
      db,
      old
        ? { ...sessionInputOf(old), ...(args.changes as object) }
        : {
            ...args,
            ...(!Object.prototype.hasOwnProperty.call(original, 'hourlyRateCents') &&
            project?.billingMode === 'hourly'
              ? { hourlyRateCents: project.hourlyRateCents }
              : {}),
          },
      old?.id,
    );
    return {
      db: saved.db,
      result: { staged: true, record: saved.record },
      receipt: {
        kind,
        operation,
        title: saved.record.title,
        category: saved.record.kind === 'lesson' ? '课时' : '辅导任务',
      },
    };
  }
  const saved =
    operation === 'update'
      ? updatePayment(db, args.id as string, args.changes as Parameters<typeof updatePayment>[2])
      : receivePayment(db, args);
  return {
    db: databaseSchema.parse(saved.db),
    result: { staged: true, record: saved.record },
    receipt: {
      kind,
      operation,
      title: `到账 ¥${money(saved.record.amountCents)}`,
      category: '辅导收入',
    },
  };
}
export const tutoringPrompt = `\n家教辅导模块：长期档案与普通任务不同，分课程辅导、保研辅导、竞赛辅导。机构/来源以 query_tutoring_sources 返回的现有名称为准，也可用用户指定名称；不要根据旧对话重新添加已更名的来源。查询档案后才能新增其事项，查询事项后才能收款。课程使用 complete_tutoring_session 由程序按本次单价快照和实际分钟估算（四舍五入到分），用户明确说已完成且提供实际分钟及本次单价或总额，即足以写 done，不需要再问“是否确认”；保研或竞赛任务用 milestone，仅未提供预计费用时询问。档案单价改变不追溯修改历史事项。长期时薪与单次优惠分开：例如长期140元/小时，首次55元/小时，这次已明确2小时则只给该事项设置hourlyRateCents=5500、actualMinutes=120、expectedCents=11000，档案仍为14000。不能把“课时”自动等同60分钟；若用户未说明每课时长度、哪一次适用优惠、学生或上课时间，应集中简短追问，不猜测或调用不存在的工具。用户给了本次总额110元时保留该明确应收，不按长期单价覆盖。没有给单价或预计费用不可杜撰；标完成不等于收到钱。补录已完成课时如果只提供日期和时长，可用lesson且start/end=null、due=上课日期、status=done、actualMinutes为用户给的分钟、expectedCents为明确金额或依已知单价计算、reminderAt=null；不能瞎填19:00等起止时间。未来排课仍必须问清起止。套餐首款须关联有真实应收的事项，不能造0元应收来收1000元；只有合同备注而无事项时，按用户明确的套餐总额建立对应结算事项，缺少总额或所对应服务才追问。“已申请薪资/已提交/待结算/还没打款”不是到账，记录在事项note并保留待收状态；没有单独的申请薪资工具，不编造操作名。只有用户明确说已实际收到才可以收款；不能为已申请薪资创建账本收入。用户明确说到账时先 query_tutoring 查询对应已完成事项，再用 create_tutoring_payment 登记，自动计入账本一次，严禁再重复记收入。未说到账日期按今天并在回执注明，不为这个默认日期单独反复确认；缺少关联事项、应收或存在多个候选时只追问必要信息，不把数据缺失说成缺少接口。修改档案的计划或长期单价可先查询再调用 update_tutoring_project；所有这些工具在家教开启时都可用。修改只传提及字段，保留学生、机构、计划和历史记录。可用 query_tutoring_sources / create_tutoring_source 查询和新增来源，update_tutoring_source 改名/合并并同步档案；删除空来源通过 request_delete_records 生成确认卡片。零档案也保留分类。更正到账用 update_tutoring_payment；用户明确撤销错误收款时使用 void_tutoring_payment 生成待确认清单，由应用在用户额外确认后同步更正账本。所有删除/撤销收款都不能跳过对话确认。不要把辅导档案、事项、收款另存一份普通任务/日程/账目。日周月年统计以到账日期为准；周一到周日，查询收款的 dateFrom/dateTo 使用明确日期范围。辅导事项 reminderAt 可设置用户明确要求的提醒时间；只有 planned 状态参与提醒，需用户在设置开启本机提醒及系统权限。排课前查询已开启的日程及辅导事项检查冲突；未开启日程时不能调用日程查询。`;
