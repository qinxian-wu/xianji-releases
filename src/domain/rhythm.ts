import { databaseSchema, localDay, newId, offsetDay, saveRecord } from './domain';
import type { Database } from './domain';
import {
  diaryFragmentSchema,
  diaryDraftSessionSchema,
  diaryIdeaSchema,
  diarySchema,
  rhythmDaySchema,
  rhythmSchema,
} from './rhythmSchema';
import type {
  Diary,
  DiaryDraftSession,
  DiaryFragment,
  DiaryIdea,
  Rhythm,
  RhythmKind,
} from './rhythmSchema';
import { defaultRhythm, defaultWeek, templateBlocks } from './rhythmTemplates';

export const rhythmOf = (db: Database): Rhythm => db.rhythm ?? defaultRhythm();
export function migrateRhythm(db: Database): Database {
  if (db.rhythm && db.diaries) return db;
  return databaseSchema.parse({ ...db, rhythm: rhythmOf(db), diaries: db.diaries ?? [] });
}
export function updateRhythm(db: Database, edit: (r: Rhythm) => void): Database {
  const rhythm = structuredClone(rhythmOf(db));
  edit(rhythm);
  return databaseSchema.parse({ ...db, rhythm: rhythmSchema.parse(rhythm) });
}
export function dayPlan(db: Database, date: string) {
  const saved = rhythmOf(db).days.find(day => day.date === date);
  const kind = defaultWeek[new Date(`${date}T12:00`).getDay()];
  return saved ?? { date, kind, blocks: templateBlocks(kind, date) };
}
export function applyDayTemplate(db: Database, date: string, kind: RhythmKind) {
  return updateRhythm(db, r => {
    r.days = [
      ...r.days.filter(d => d.date !== date),
      rhythmDaySchema.parse({ date, kind, blocks: templateBlocks(kind, date) }),
    ];
  });
}
export const weekStart = (day: string) =>
  offsetDay(day, -((new Date(`${day}T12:00`).getDay() + 6) % 7));
const afterReset = (createdAt: string, day: string, resets: Rhythm['weekResets']) => {
  const at = resets.filter(r => r.day <= day).sort((a, b) => b.at.localeCompare(a.at))[0]?.at;
  return !at || createdAt > at;
};
/** Income is read once from the existing ledger; only designated extra expenses subtract from the budget progress. */
export function financeSummary(db: Database, day = localDay()) {
  const r = rhythmOf(db),
    start = weekStart(day),
    month = day.slice(0, 7);
  const entryMap = new Map(r.entries.map(e => [e.transactionId, e]));
  const monthResets = r.monthResets.filter(x => x.day.startsWith(month));
  const weekResets = [...r.weekResets, ...r.monthResets].filter(x => x.day >= start);
  const monthRows = db.transactions.filter(
    t => t.date.startsWith(month) && t.date <= day && afterReset(t.createdAt, day, monthResets),
  );
  const netCents = monthRows.reduce(
    (sum, t) =>
      sum +
      (t.kind === 'income'
        ? t.amountCents
        : entryMap.get(t.id)?.type === 'extra'
          ? -t.amountCents
          : 0),
    0,
  );
  const hoursIn = (from: string, resets: Rhythm['weekResets']) => {
    const quick = db.transactions
      .filter(t => t.date >= from && t.date <= day && afterReset(t.createdAt, day, resets))
      .reduce(
        (sum, t) => sum + (entryMap.get(t.id)?.type === 'lesson' ? entryMap.get(t.id)!.minutes : 0),
        0,
      );
    const existing = db.tutoring.sessions
      .filter(
        s =>
          s.kind === 'lesson' &&
          s.status === 'done' &&
          (s.start?.slice(0, 10) ?? s.due ?? '') >= from &&
          (s.start?.slice(0, 10) ?? s.due ?? '') <= day &&
          afterReset(s.createdAt, day, resets),
      )
      .reduce((sum, s) => sum + (s.actualMinutes ?? 0), 0);
    return (quick + existing) / 60;
  };
  const balanceCents = r.budget.rent + r.budget.utilities + r.budget.food + r.budget.shopping;
  const weekHours = hoursIn(start, weekResets),
    monthHours = hoursIn(`${month}-01`, monthResets);
  return {
    netCents,
    balanceCents,
    weekHours,
    monthHours,
    monthRows,
    totalHours: weekHours * (1 + r.budget.prepRatio),
    remainingHours: Math.max(0, balanceCents - netCents) / r.budget.hourlyRate,
    progress: balanceCents > 0 ? netCents / balanceCents : netCents >= 0 ? 1 : 0,
    level: weekHours > 12 ? 'over' : weekHours >= 10 ? 'ideal' : 'calm',
  };
}
export function addRhythmEntry(
  db: Database,
  input: {
    type: 'lesson' | 'income' | 'extra';
    minutes: number;
    amountCents: number;
    date: string;
    title: string;
  },
) {
  if (
    input.type === 'lesson' &&
    (!Number.isInteger(input.minutes) || input.minutes <= 0 || input.minutes > 1440)
  )
    throw Error('授课时长须为 1–1440 分钟');
  const result = saveRecord(db, 'transaction', {
    date: input.date,
    title: input.title,
    amountCents: input.amountCents,
    kind: input.type === 'extra' ? 'expense' : 'income',
    category:
      input.type === 'lesson' ? '家教收入' : input.type === 'extra' ? '计划外支出' : '其他收入',
    note: '',
  });
  return updateRhythm(result.db, r => {
    r.entries.push({
      id: newId(),
      transactionId: result.record.id,
      type: input.type,
      minutes: input.type === 'lesson' ? input.minutes : 0,
      createdAt: result.record.createdAt,
    });
  });
}
export function toggleCheck(db: Database, date: string, id: string, checked?: boolean) {
  return updateRhythm(db, r => {
    const row = r.checks.find(x => x.date === date) ?? { date, ids: [] };
    const next = checked ?? !row.ids.includes(id);
    row.ids = next ? [...new Set([...row.ids, id])] : row.ids.filter(x => x !== id);
    r.checks = [...r.checks.filter(x => x.date !== date), row];
  });
}
export function completeMeditation(db: Database, id: string, endedAt: number) {
  const r = rhythmOf(db);
  if (r.meditation.completedIds.includes(id)) return db;
  if (r.meditation.session?.id !== id || r.meditation.session.status !== 'active') return db;
  const date = new Date(endedAt),
    care = date.getHours() < 15 ? 'care-morning' : 'care-evening';
  const checked = r.careItems.some(x => x.id === care)
    ? toggleCheck(db, localDay(date), care, true)
    : db;
  return updateRhythm(checked, next => {
    next.meditation.completedIds.push(id);
    if (next.meditation.session?.id === id) next.meditation.session.status = 'done';
  });
}
export function dailySnapshot(db: Database, day: string) {
  const r = rhythmOf(db),
    summary = financeSummary(db, day);
  const ids = r.checks.find(x => x.date === day)?.ids ?? [];
  return {
    date: day,
    kind: dayPlan(db, day).kind,
    weekHours: summary.weekHours,
    careCompleted: r.careItems.filter(x => ids.includes(x.id)).map(x => x.title),
    netCents: summary.netCents,
    balanceCents: summary.balanceCents,
    progress: summary.progress,
    overloaded: summary.level === 'over',
    capturedAt: new Date().toISOString(),
  };
}
export function saveDiary(
  db: Database,
  input: Pick<Diary, 'date' | 'content' | 'moodScore' | 'tags'> &
    Partial<Pick<Diary, 'mode' | 'personaId' | 'sourceFragments' | 'charges'>>,
  id?: string,
) {
  const old = id ? db.diaries?.find(x => x.id === id) : undefined;
  if (id && !old) throw Error('日记已不存在，请重新打开');
  const now = new Date().toISOString();
  const changed =
    old?.content !== input.content ||
    old?.date !== input.date ||
    old?.moodScore !== input.moodScore ||
    JSON.stringify(old?.tags) !== JSON.stringify(input.tags);
  const entry = diarySchema.parse({
    ...old,
    ...input,
    id: old?.id ?? newId(),
    dailySnapshot: dailySnapshot(db, input.date),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    ...(changed ? { aiSummary: '', aiKeyEvents: [], summaryFor: '' } : {}),
  });
  return {
    db: databaseSchema.parse({
      ...db,
      diaries: [...(db.diaries ?? []).filter(x => x.id !== entry.id), entry],
    }),
    entry,
  };
}
export function addDiaryFragment(
  db: Database,
  input: { date: string; text: string; moodHint?: number; at?: string },
) {
  const fragment: DiaryFragment = diaryFragmentSchema.parse({
    id: newId(),
    date: input.date,
    at: input.at ?? new Date().toISOString(),
    text: input.text,
    ...(input.moodHint ? { moodHint: input.moodHint } : {}),
  });
  return {
    fragment,
    db: updateRhythm(db, r => {
      r.diaryFragments = [...(r.diaryFragments ?? []), fragment];
    }),
  };
}
export function removeDiaryFragment(db: Database, id: string) {
  return updateRhythm(db, r => {
    r.diaryFragments = (r.diaryFragments ?? []).filter(f => f.id !== id);
  });
}
export function markFragmentsUsed(db: Database, fragmentIds: string[], diaryId: string) {
  if (!fragmentIds.length) return db;
  const set = new Set(fragmentIds);
  return updateRhythm(db, r => {
    r.diaryFragments = (r.diaryFragments ?? []).map(f =>
      set.has(f.id) ? { ...f, usedInDiaryId: diaryId } : f,
    );
  });
}
export function upsertDraftSession(db: Database, session: DiaryDraftSession) {
  const parsed = diaryDraftSessionSchema.parse(session);
  return updateRhythm(db, r => {
    r.diaryDraftSessions = [
      ...(r.diaryDraftSessions ?? []).filter(s => s.id !== parsed.id),
      parsed,
    ];
  });
}
export function removeDraftSession(db: Database, id: string) {
  return updateRhythm(db, r => {
    r.diaryDraftSessions = (r.diaryDraftSessions ?? []).filter(s => s.id !== id);
  });
}
export function saveIdea(
  db: Database,
  input: Pick<DiaryIdea, 'title' | 'content' | 'tags'> &
    Partial<Pick<DiaryIdea, 'status' | 'personaId' | 'sourceDate' | 'chatHistory' | 'charges'>>,
  id?: string,
) {
  const currentIdeas = rhythmOf(db).diaryIdeas ?? [];
  const old = id ? currentIdeas.find(x => x.id === id) : undefined;
  if (id && !old) throw Error('灵感已不存在，请刷新后重试');
  const now = new Date().toISOString();
  const idea = diaryIdeaSchema.parse({
    ...old,
    ...input,
    id: old?.id ?? newId(),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
  });
  return {
    idea,
    db: updateRhythm(db, r => {
      r.diaryIdeas = [...(r.diaryIdeas ?? []).filter(x => x.id !== idea.id), idea];
    }),
  };
}
export function removeIdea(db: Database, id: string) {
  return updateRhythm(db, r => {
    r.diaryIdeas = (r.diaryIdeas ?? []).filter(x => x.id !== id);
  });
}
