import { describe, expect, it } from 'vitest';
import { databaseSchema, emptyDatabase, saveRecord, recordInput } from './domain';
import {
  addDiaryFragment,
  addRhythmEntry,
  applyDayTemplate,
  completeMeditation,
  dailySnapshot,
  dayPlan,
  financeSummary,
  markFragmentsUsed,
  migrateRhythm,
  removeDiaryFragment,
  removeDraftSession,
  removeIdea,
  rhythmOf,
  saveDiary,
  saveIdea,
  toggleCheck,
  updateRhythm,
  upsertDraftSession,
  weekStart,
} from './rhythm';
import { recordOperation, reverseOperation, mergeStagedDatabase } from './operations';
import { saveProject, saveSession, receivePayment } from './tutoring';
const day = '2026-11-28';
const entry = (db = emptyDatabase(), minutes = 60, amountCents = 12000, date = day) =>
  addRhythmEntry(db, { type: 'lesson', minutes, amountCents, date, title: '合成授课' });

describe('生活节律与财务', () => {
  it('旧库只新增节律与日记字段，迁移幂等且保留所有原记录', () => {
    const old = saveRecord(emptyDatabase(), 'task', { title: '合成旧任务' }).db;
    const next = migrateRhythm(old);
    for (const key of Object.keys(old))
      expect(next[key as keyof typeof old]).toEqual(old[key as keyof typeof old]);
    expect(next.rhythm?.budget.hourlyRate).toBe(12000);
    expect(next.diaries).toEqual([]);
    expect(migrateRhythm(next)).toBe(next);
  });
  it('默认平衡线为4300元，快捷授课只产生一笔账目', () => {
    const db = entry();
    const s = financeSummary(db, day);
    expect(db.transactions).toHaveLength(1);
    expect(s.balanceCents).toBe(430000);
    expect(s.netCents).toBe(12000);
    expect(s.weekHours).toBe(1);
    expect(s.totalHours).toBe(3);
    expect(s.remainingHours).toBeCloseTo(34.833333);
  });
  it('普通支出不重复扣预算，额外支出扣净收入，修改原账本自动更新', () => {
    let db = entry();
    db = saveRecord(db, 'transaction', {
      title: '合成日常支出',
      kind: 'expense',
      category: '餐饮',
      date: day,
      amountCents: 5000,
    }).db;
    db = addRhythmEntry(db, {
      type: 'extra',
      minutes: 0,
      amountCents: 2000,
      date: day,
      title: '合成额外支出',
    });
    expect(financeSummary(db, day).netCents).toBe(10000);
    db = saveRecord(
      db,
      'transaction',
      { ...recordInput(db.transactions[0]), amountCents: 15000 },
      db.transactions[0].id,
    ).db;
    expect(financeSummary(db, day).netCents).toBe(13000);
  });
  it('删除快捷账目后课时与收入一起消失，不残留重复收入', () => {
    const db = entry();
    db.transactions = [];
    expect(financeSummary(db, day)).toMatchObject({ netCents: 0, weekHours: 0 });
  });
  it('既有辅导课时和到账自动关联且不重复计算', () => {
    let db = saveProject(emptyDatabase(), {
      title: '合成课程',
      student: '合成同学',
      category: '课程辅导',
      billingMode: 'hourly',
      hourlyRateCents: 10000,
    }).db;
    db = saveSession(db, {
      projectId: db.tutoring.projects[0].id,
      title: '合成授课',
      start: `${day}T10:00`,
      end: `${day}T11:00`,
      status: 'done',
      actualMinutes: 60,
      expectedCents: 10000,
    }).db;
    db = receivePayment(db, {
      sessionId: db.tutoring.sessions[0].id,
      amountCents: 10000,
      date: day,
    }).db;
    expect(financeSummary(db, day)).toMatchObject({ netCents: 10000, monthHours: 1, weekHours: 1 });
  });
  it('自然周按周一分界，跨月不带入上月收入', () => {
    const db = entry(entry(emptyDatabase(), 60, 12000, '2026-11-22'), 120, 24000, '2026-11-23');
    expect(weekStart(day)).toBe('2026-11-23');
    expect(financeSummary(db, day)).toMatchObject({ weekHours: 2, monthHours: 3, netCents: 36000 });
    expect(financeSummary(db, '2026-12-01')).toMatchObject({ monthHours: 0, netCents: 0 });
  });
  it('10与12小时都属理想区间，超过12小时预警', () => {
    for (const [hours, level] of [
      [9, 'calm'],
      [10, 'ideal'],
      [12, 'ideal'],
      [13, 'over'],
    ] as const)
      expect(financeSummary(entry(emptyDatabase(), hours * 60), day).level).toBe(level);
  });
  it('重置统计保留账本且可撤销，新周不清空本月收入', () => {
    let db = entry();
    db.transactions[0].createdAt = '2026-11-28T01:00:00.000Z';
    const next = updateRhythm(db, r => {
      r.weekResets.push({ day, at: '2026-11-28T02:00:00.000Z' });
    });
    expect(financeSummary(next, day)).toMatchObject({
      weekHours: 0,
      netCents: 12000,
      monthHours: 1,
    });
    const journal = recordOperation(db, next, '重置');
    expect(reverseOperation(journal.db, journal.operation!.id).rhythm).toEqual(db.rhythm);
    const month = updateRhythm(next, r => {
      r.monthResets.push({ day, at: '2026-11-28T03:00:00.000Z' });
    });
    expect(financeSummary(month, day)).toMatchObject({ weekHours: 0, netCents: 0, monthHours: 0 });
    expect(month.transactions).toEqual(db.transactions);
  });
  it('非法金额、零时薪、无效日期和倒置时段被拒绝', () => {
    expect(() => entry(emptyDatabase(), 0)).toThrow();
    expect(() => entry(emptyDatabase(), 60, 1.2)).toThrow();
    expect(() => entry(emptyDatabase(), 60, 100, '2026-02-30')).toThrow();
    expect(() =>
      updateRhythm(emptyDatabase(), r => {
        r.budget.hourlyRate = 0;
      }),
    ).toThrow();
    expect(() =>
      updateRhythm(emptyDatabase(), r => {
        r.budget.safety = 1;
      }),
    ).toThrow();
  });
});

describe('日模板、每日打卡与日记', () => {
  it('三套完整模板保留周一与周日的差异', () => {
    expect(dayPlan(emptyDatabase(), '2026-11-23').blocks[1].title).toContain('备课');
    expect(dayPlan(emptyDatabase(), '2026-11-25').blocks[1].title).toContain('自由');
    expect(dayPlan(emptyDatabase(), '2026-11-29').blocks[5].title).toContain('周复盘');
    expect(dayPlan(emptyDatabase(), day).blocks).toHaveLength(7);
    expect(dayPlan(emptyDatabase(), '2026-11-24').blocks).toHaveLength(8);
  });
  it('日模板替换只作用于所选日期，完成与自定义内容可备份', () => {
    let db = applyDayTemplate(emptyDatabase(), day, 'quiet');
    db = updateRhythm(db, r => {
      r.days[0].blocks[0].done = true;
    });
    expect(dayPlan(db, day).kind).toBe('quiet');
    expect(dayPlan(db, '2026-11-29').kind).toBe('earning');
    expect(
      databaseSchema.parse(JSON.parse(JSON.stringify(db))).rhythm?.days[0].blocks[0].done,
    ).toBe(true);
  });
  it('打卡按自然日隔离，重复完成冥想不会重复打卡', () => {
    let db = toggleCheck(emptyDatabase(), day, 'care-photo');
    expect(rhythmOf(db).checks.find(x => x.date === '2026-11-29')).toBeUndefined();
    const end = new Date(`${day}T15:00:00`).getTime();
    db = updateRhythm(db, r => {
      r.meditation.session = {
        id: 'session',
        startedAt: end - 300000,
        endsAt: end,
        status: 'active',
      };
    });
    db = completeMeditation(db, 'session', end);
    expect(rhythmOf(db).checks[0].ids).toEqual(['care-photo', 'care-evening']);
    expect(completeMeditation(db, 'session', end)).toBe(db);
  });
  it('跨午夜冥想按结束日期打卡，取消的冥想不自动打卡', () => {
    const end = new Date('2026-11-29T00:02:00').getTime();
    const db = updateRhythm(emptyDatabase(), r => {
      r.meditation.session = { id: 's', startedAt: end - 900000, endsAt: end, status: 'active' };
    });
    expect(rhythmOf(completeMeditation(db, 's', end)).checks).toEqual([
      { date: '2026-11-29', ids: ['care-morning'] },
    ]);
    const cancelled = updateRhythm(db, r => {
      r.meditation.session!.status = 'cancelled';
    });
    expect(completeMeditation(cancelled, 's', end)).toBe(cancelled);
  });
  it('日记快照、摘要、聊天完整备份；之后的财务变化不篡改快照', () => {
    const before = entry();
    const saved = saveDiary(before, {
      date: day,
      content: '合成日记',
      tags: ['学习'],
      moodScore: 3,
    });
    const next = entry(saved.db);
    expect(next.diaries![0].dailySnapshot.netCents).toBe(12000);
    expect(dailySnapshot(next, day).netCents).toBe(24000);
    expect(databaseSchema.parse(JSON.parse(JSON.stringify(next))).diaries).toEqual(next.diaries);
  });
  it('修改正文使旧摘要失效，保留该篇对话并阻止保存已删除日记', () => {
    const saved = saveDiary(emptyDatabase(), {
      date: day,
      content: '旧正文',
      tags: [],
      moodScore: 3,
    });
    saved.db.diaries![0].aiSummary = '旧摘要';
    saved.db.diaries![0].chatHistory = [
      {
        id: 'chat',
        at: day,
        role: 'assistant',
        content: '合成回复',
        status: 'complete',
        references: [],
      },
    ];
    const updated = saveDiary(
      saved.db,
      { date: day, content: '新正文', tags: [], moodScore: 4 },
      saved.entry.id,
    );
    expect(updated.entry.aiSummary).toBe('');
    expect(updated.entry.chatHistory).toHaveLength(1);
    expect(() =>
      saveDiary(
        emptyDatabase(),
        { date: day, content: '新正文', tags: [], moodScore: 4 },
        saved.entry.id,
      ),
    ).toThrow();
  });
  it('新的日记写入不会被等待中的旧助手整库覆盖，撤销冲突保留后改动', () => {
    const base = emptyDatabase(),
      staged = saveRecord(base, 'task', { title: '助手任务' }).db;
    const current = saveDiary(base, { date: day, content: '合成日记', tags: [], moodScore: 3 }).db;
    const next = mergeStagedDatabase(base, staged, current);
    expect(next.diaries).toHaveLength(1);
    expect(next.tasks).toHaveLength(1);
    const journal = recordOperation(base, current, '写日记');
    const edited = saveDiary(
      journal.db,
      { date: day, content: '后续更改', tags: [], moodScore: 3 },
      current.diaries![0].id,
    ).db;
    expect(() => reverseOperation(edited, journal.operation!.id)).toThrow('后来已被修改');
  });
  it('碎片胶囊、对话草稿、人格成篇标记可完整备份，并兼容 0.9.0 无新字段旧备份', () => {
    let db = addDiaryFragment(emptyDatabase(), {
      date: day,
      text: '路边阳光很好',
      at: `${day}T12:00:00.000Z`,
    }).db;
    const fragId = db.rhythm!.diaryFragments![0].id;
    db = upsertDraftSession(db, {
      id: `draft-${day}`,
      date: day,
      personaId: 'gentle-friend',
      messages: [],
      capturedNotes: [{ id: 'n1', text: '阳光很好', at: `${day}T21:00:00.000Z` }],
      createdAt: `${day}T21:00:00.000Z`,
      updatedAt: `${day}T21:00:00.000Z`,
    });
    const saved = saveDiary(db, {
      date: day,
      content: '今天阳光不错。',
      moodScore: 4,
      tags: ['散步'],
      mode: 'dialogue',
      personaId: 'gentle-friend',
      sourceFragments: [fragId],
    });
    let next = markFragmentsUsed(saved.db, [fragId], saved.entry.id);
    next = removeDraftSession(next, `draft-${day}`);
    const parsed = databaseSchema.parse(JSON.parse(JSON.stringify(next)));
    expect(parsed.rhythm?.diaryFragments?.[0].usedInDiaryId).toBe(saved.entry.id);
    expect(parsed.rhythm?.diaryDraftSessions).toEqual([]);
    expect(parsed.diaries?.[0].mode).toBe('dialogue');

    next = removeDiaryFragment(next, fragId);
    expect(next.rhythm?.diaryFragments).toEqual([]);

    // 0.9.0 无新版字段旧备份可无损通过
    const legacy = saveDiary(emptyDatabase(), {
      date: day,
      content: '0.9.0 原生记录',
      moodScore: 3,
      tags: [],
    }).db;
    expect(databaseSchema.parse(JSON.parse(JSON.stringify(legacy))).diaries?.[0].content).toBe(
      '0.9.0 原生记录',
    );
  });
  it('灵感 Idea 与创意对话草稿可独立保存、更新状态与删除，不混入日记表', () => {
    let db = upsertDraftSession(emptyDatabase(), {
      id: 'draft-idea',
      kind: 'idea',
      date: day,
      personaId: 'clear-coach',
      messages: [
        {
          id: 'im1',
          role: 'user',
          content: '想做一个按语感写日记的小功能',
          at: `${day}T14:00:00.000Z`,
          status: 'complete',
          references: [],
        },
      ],
      capturedNotes: [],
      createdAt: `${day}T14:00:00.000Z`,
      updatedAt: `${day}T14:00:00.000Z`,
    });
    const saved = saveIdea(db, {
      title: '语感保真日记模式',
      content: '先口述对话，再按本人句式与习惯整理成篇。',
      tags: ['产品', 'AI'],
      status: 'spark',
      personaId: 'clear-coach',
      sourceDate: day,
      chatHistory: db.rhythm!.diaryDraftSessions![0].messages,
    });
    expect(saved.db.diaries ?? []).toHaveLength(0);
    expect(saved.db.rhythm?.diaryIdeas).toHaveLength(1);

    const updated = saveIdea(
      saved.db,
      {
        title: saved.idea.title,
        content: saved.idea.content,
        tags: saved.idea.tags,
        status: 'exploring',
      },
      saved.idea.id,
    );
    expect(updated.idea.status).toBe('exploring');
    expect(updated.idea.chatHistory).toHaveLength(1);
    const parsed = databaseSchema.parse(JSON.parse(JSON.stringify(updated.db)));
    expect(parsed.rhythm?.diaryIdeas?.[0].title).toBe('语感保真日记模式');

    const cleared = removeIdea(updated.db, saved.idea.id);
    expect(cleared.rhythm?.diaryIdeas).toEqual([]);
  });
});
