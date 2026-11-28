import { moduleIds, moduleLabels } from '../domain/modules';
import { focusSummary } from '../domain/wellness';
import { z } from 'zod';
import { localDay, money, offsetDay } from '../domain/domain';
import type { Database } from '../domain/domain';
import type { Modules } from '../domain/modules';
import { ledgerRange } from '../domain/ledger';
import { distribution, eventMinutes, expenseDistribution } from '../domain/statistics';
// General productivity reports do not silently include private diary or rhythm records.
export const reviewModuleIds = moduleIds.filter(id => id !== 'rhythm' && id !== 'diary');

const barSchema = z.object({
  label: z.string().max(160),
  value: z.number().nonnegative(),
  unit: z.string().max(10),
});
export const reviewReportSchema = z.object({
  scope: z.array(z.enum(moduleIds)).max(6).optional(),
  sections: z
    .array(z.object({ title: z.string().max(80), rows: z.array(barSchema).max(6) }))
    .max(7)
    .optional(),
  at: z.string(),
  start: z.string(),
  end: z.string(),
  period: z.enum(['day', 'week']),
  metrics: z.array(z.object({ label: z.string(), value: z.string() })).max(12),
  expense: z.array(barSchema).max(6),
  time: z.array(barSchema).max(6),
  sources: z
    .array(z.object({ id: z.string(), module: z.string(), title: z.string(), detail: z.string() }))
    .max(200),
  sourceCount: z.number().int().nonnegative(),
  notes: z.array(z.string()).max(12),
  summary: z.string().max(4000),
});
export type ReviewReport = z.infer<typeof reviewReportSchema>;
const compact = (rows: { label: string; value: number }[], unit: string) => [
  ...rows.slice(0, 5).map(row => ({ ...row, unit })),
  ...(rows.length > 5
    ? [{ label: '其他', value: rows.slice(5).reduce((sum, row) => sum + row.value, 0), unit }]
    : []),
];

/** All numerical facts are calculated locally; the model only explains them. */
export function makeReviewReport(
  db: Database,
  modules: Modules,
  day = localDay(),
  period: 'day' | 'week' = 'day',
): ReviewReport {
  const { start, end } = ledgerRange(day, period),
    inRange = (date: string | null) => !!date && date >= start && date <= end;
  const metrics: ReviewReport['metrics'] = [],
    sources: ReviewReport['sources'] = [],
    notes: string[] = [];
  const add = (id: string, module: string, title: string, detail: string) =>
    sources.push({ id, module, title, detail });
  if (modules.tasks) {
    const tasks = db.tasks.filter(task => inRange(task.due)),
      done = tasks.filter(task => task.status === 'done').length;
    metrics.push({ label: '本期到期任务 · 当前已完成', value: `${done} / ${tasks.length} 件` });
    notes.push(
      '任务按截止日期归入本期，展示生成时的完成状态；不是本期实际完成次数，无截止日期的任务不计入。',
    );
    tasks.forEach(task =>
      add(
        task.id,
        '任务',
        task.title,
        `${task.due} · ${task.status === 'done' ? '已完成' : '待完成'} · ${task.category}`,
      ),
    );
  }
  const events = modules.calendar
    ? db.events.filter(
        event => event.start < `${offsetDay(end, 1)}T00:00` && event.end > `${start}T00:00`,
      )
    : [];
  const minutes = (event: (typeof events)[number]) => {
    let value = 0;
    for (let date = start; date <= end; date = offsetDay(date, 1))
      value += eventMinutes(event, date);
    return value;
  };
  const time = compact(
    distribution(events, event => event.category, minutes),
    '分钟',
  );
  if (modules.calendar) {
    metrics.push({
      label: '本期安排时长',
      value: `${Number((events.reduce((sum, event) => sum + minutes(event), 0) / 60).toFixed(2))} 小时`,
    });
    notes.push('日程按本期重叠部分累计，重叠安排分别计时；表示已安排时间，不代表实际工作时长。');
    events.forEach(event =>
      add(event.id, '日程', event.title, `${event.start}—${event.end} · ${minutes(event)} 分钟`),
    );
  }
  const paidIds = new Set(db.tutoring.payments.map(payment => payment.transactionId));
  const transactions = db.transactions.filter(
    row => inRange(row.date) && (modules.ledger || (modules.tutoring && paidIds.has(row.id))),
  );
  const income = transactions
      .filter(row => row.kind === 'income')
      .reduce((sum, row) => sum + row.amountCents, 0),
    expense = transactions
      .filter(row => row.kind === 'expense')
      .reduce((sum, row) => sum + row.amountCents, 0);
  if (modules.ledger || modules.tutoring) {
    metrics.push({
      label: modules.ledger ? '本期实际收入' : '本期辅导到账',
      value: `¥${money(income)}`,
    });
    if (modules.ledger)
      metrics.push(
        { label: '本期支出', value: `¥${money(expense)}` },
        { label: '本期结余', value: `¥${money(income - expense)}` },
      );
    notes.push('收入只计已登记到账；辅导收款及关联账目只计一次，申请薪资和应收不算收入。');
    transactions.forEach(row =>
      add(
        row.id,
        '记账',
        row.title,
        `${row.date} · ${row.category} · ${row.kind === 'income' ? '+' : '-'}¥${money(row.amountCents)}`,
      ),
    );
  }
  if (modules.tutoring) {
    const done = db.tutoring.sessions.filter(session => session.status === 'done'),
      sessions = done.filter(session => inRange(session.start?.slice(0, 10) ?? session.due));
    const received = new Map<string, number>();
    db.tutoring.payments.forEach(payment =>
      received.set(payment.sessionId, (received.get(payment.sessionId) ?? 0) + payment.amountCents),
    );
    const unpaid = done.filter(
      session => (session.expectedCents ?? 0) > (received.get(session.id) ?? 0),
    );
    metrics.push(
      {
        label: '本期实际辅导课时',
        value: `${Number((sessions.filter(session => session.kind === 'lesson').reduce((sum, session) => sum + (session.actualMinutes ?? 0), 0) / 60).toFixed(2))} 小时`,
      },
      {
        label: '当前全部待收款',
        value: `¥${money(unpaid.reduce((sum, session) => sum + (session.expectedCents ?? 0) - (received.get(session.id) ?? 0), 0))}`,
      },
    );
    notes.push(
      '辅导按课程开始日期或补录日期归期，60分钟为1小时；待收款为生成时全部已完成辅导的余额，不受本期限制。',
    );
    [...new Map([...sessions, ...unpaid].map(session => [session.id, session])).values()].forEach(
      session =>
        add(
          session.id,
          '辅导',
          session.title,
          `${session.start?.slice(0, 10) ?? session.due ?? '无日期'} · ${session.actualMinutes ?? 0} 分钟 · 应收 ¥${money(session.expectedCents ?? 0)} · 当前待收 ¥${money((session.expectedCents ?? 0) - (received.get(session.id) ?? 0))}`,
        ),
    );
  }
  if (modules.fitness) {
    const workouts = db.workouts.filter(r => r.status === 'done' && inRange(r.date));
    metrics.push(
      { label: '本期完成训练', value: `${workouts.length} 次` },
      {
        label: '已记录训练时长',
        value: `${workouts.reduce((n, r) => n + (r.durationMinutes ?? 0), 0)} 分钟`,
      },
    );
    notes.push('健身仅统计已完成训练，未填时长不估计，不把计划算作实际。');
    workouts.forEach(r =>
      add(
        r.id,
        '健身',
        r.title,
        `${r.date} · ${r.exercises.length} 项运动 · ${r.durationMinutes ?? '未填'} 分钟`,
      ),
    );
  }
  if (modules.focus) {
    const result = focusSummary(db, start, end);
    metrics.push(
      { label: '本期实际专注', value: `${(result.seconds / 60).toFixed(1)} 分钟` },
      { label: '本期专注结束', value: `${result.completed} 次` },
    );
    notes.push(
      '专注按实际计时时段归期，扣除暂停并裁剪跨日；提前结束和取消前计时保留，不表示关联任务已完成。',
    );
    result.rows.forEach(({ session, seconds }) =>
      add(
        session.id,
        '专注',
        session.title,
        `${session.category} · 本期 ${(seconds / 60).toFixed(1)} 分钟`,
      ),
    );
  }
  const sections: NonNullable<ReviewReport['sections']> = [];
  if (modules.tasks) {
    const tasks = db.tasks.filter(t => inRange(t.due));
    sections.push({
      title: '本期到期任务 · 当前完成分布',
      rows: compact(
        [
          { label: '已完成', value: tasks.filter(t => t.status === 'done').length },
          { label: '待完成', value: tasks.filter(t => t.status === 'todo').length },
        ].filter(r => r.value > 0),
        '件',
      ),
    });
  }
  if (modules.calendar) sections.push({ title: '日程安排时间分布', rows: time });
  if (modules.ledger)
    sections.push({
      title: '支出分类分布',
      rows: compact(expenseDistribution(transactions), '分'),
    });
  if (modules.tutoring) {
    const sessions = db.tutoring.sessions.filter(
      s => s.status === 'done' && s.kind === 'lesson' && inRange(s.start?.slice(0, 10) ?? s.due),
    );
    sections.push({
      title: '实际辅导课时分布',
      rows: compact(
        distribution(
          sessions,
          s => db.tutoring.projects.find(p => p.id === s.projectId)?.category ?? '其他',
          s => s.actualMinutes ?? 0,
        ),
        '分钟',
      ),
    });
  }
  if (modules.fitness) {
    const exercises = db.workouts
      .filter(r => r.status === 'done' && inRange(r.date))
      .flatMap(r => r.exercises);
    sections.push({
      title: '已完成运动项目分布',
      rows: compact(
        distribution(
          exercises,
          e => e.category,
          () => 1,
        ),
        '项',
      ),
    });
  }
  if (modules.focus) {
    const result = focusSummary(db, start, end);
    sections.push(
      {
        title: '专注分类 · 实际计时',
        rows: compact(
          result.categories.map(r => ({ label: r.label, value: r.value / 60 })),
          '分钟',
        ),
      },
      {
        title: '各任务专注时长',
        rows: compact(
          result.tasks.map(r => ({ label: r.label, value: r.value / 60 })),
          '分钟',
        ),
      },
    );
  }
  const scope = reviewModuleIds.filter(id => modules[id]);
  if (!metrics.length) notes.push('当前所有业务模块均关闭，本报告没有统计业务内容。');
  const summary = `${start === end ? start : `${start} 至 ${end}`}复盘\n范围：${scope.map(id => moduleLabels[id]).join('、') || '无'}\n${metrics.map(row => `${row.label}：${row.value}`).join('\n')}\n统计口径：${notes.join(' ')}`;
  return reviewReportSchema.parse({
    at: new Date().toISOString(),
    start,
    end,
    period,
    metrics,
    scope,
    sections,
    expense: compact(expenseDistribution(transactions), '分'),
    time,
    sources: sources.slice(0, 200),
    sourceCount: sources.length,
    notes,
    summary,
  });
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const escape = (value: string) => value.replace(/[&<>"']/g, char => entities[char]);
/** Fixed SVG drawing program: no generated scripts, external assets or model numbers. */
export function reviewSvg(report: ReviewReport): string {
  const sections = report.sections ?? [
    { title: '支出分类分布', rows: report.expense },
    { title: '日程安排时间分布', rows: report.time },
  ];
  const metricRows = Math.ceil(report.metrics.length / 2),
    chartY = 205 + metricRows * 112,
    height = chartY + Math.max(1, sections.length) * 245 + 140;
  const text = (x: number, y: number, value: string, size = 22, color = '#25262d') =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${escape(value)}</text>`;
  let body = `<rect width="960" height="${height}" fill="#f5f4f1"/><rect x="36" y="36" width="888" height="${height - 72}" rx="28" fill="#ffffff"/>`;
  body +=
    text(72, 90, '弦记 · ' + (report.period === 'day' ? '一日复盘' : '一周复盘'), 32) +
    text(
      72,
      128,
      report.start === report.end ? report.start : report.start + ' — ' + report.end,
      20,
      '#767782',
    );
  body += text(
    72,
    157,
    '复盘范围：' + (report.scope?.map(id => moduleLabels[id]).join('、') ?? '生成时全部已开启模块'),
    16,
    '#767782',
  );
  report.metrics.forEach((row, index) => {
    const x = 72 + (index % 2) * 418,
      y = 203 + Math.floor(index / 2) * 112;
    body +=
      `<rect x="${x}" y="${y - 25}" width="394" height="94" rx="14" fill="#f6f6f8"/>` +
      text(x + 18, y, row.label, 16, '#737580') +
      text(x + 18, y + 40, row.value, 29);
  });
  const chart = (rows: ReviewReport['expense'], title: string, y: number) => {
    let svg = text(72, y, title, 24),
      sum = rows.reduce((n, row) => n + row.value, 0),
      max = Math.max(1, ...rows.map(row => row.value));
    if (!rows.length) return svg + text(72, y + 45, '暂无本期记录', 18, '#8b8d97');
    rows.forEach((row, index) => {
      const yy = y + 40 + index * 33,
        amount =
          row.unit === '分'
            ? '¥' + money(row.value)
            : row.unit === '分钟'
              ? Number((row.value / 60).toFixed(2)) + ' 小时'
              : Number(row.value.toFixed(2)) + ' ' + row.unit;
      svg +=
        text(72, yy, row.label.length > 9 ? row.label.slice(0, 9) + '…' : row.label, 17) +
        `<rect x="262" y="${yy - 17}" width="${Math.round((row.value / max) * 345)}" height="20" rx="6" fill="${['#ee577b', '#507bc8', '#39a995', '#d59538', '#8971c1', '#959aa7'][index]}"/>` +
        text(635, yy, `${amount} · ${Math.round((row.value / sum) * 100)}%`, 16);
    });
    return svg;
  };
  sections.forEach((section, index) => {
    body += chart(section.rows, section.title, chartY + 20 + index * 245);
  });
  body +=
    text(
      72,
      height - 105,
      '仅包含所选模块 · 数据由本地程序计算 · 完整口径和来源请看原对话',
      16,
      '#8b8d97',
    ) +
    text(
      72,
      height - 77,
      '生成于 ' + new Date(report.at).toLocaleString('zh-CN') + ' · 明细与完整统计口径保存在原对话',
      15,
      '#8b8d97',
    );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}"><g font-family="Microsoft YaHei,PingFang SC,Noto Sans CJK SC,sans-serif">${body}</g></svg>`;
}

export async function reviewPng(report: ReviewReport): Promise<string> {
  const url = URL.createObjectURL(new Blob([reviewSvg(report)], { type: 'image/svg+xml' }));
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          if (!context) throw Error('当前设备无法绘制图片');
          context.drawImage(image, 0, 0);
          const data = canvas.toDataURL('image/png');
          if (!data.startsWith('data:image/png;base64,')) throw Error('图片生成失败');
          resolve(data);
        } catch (error) {
          reject(error);
        }
      };
      image.onerror = () => reject(Error('复盘图片生成失败，请重试'));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
