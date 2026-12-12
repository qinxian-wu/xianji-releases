import { diaryLocalTime } from '../../domain/diaryTime';
import { diaryLimits } from '../../domain/diaryLimits';
import type { DiaryFragment, Diary } from '../../domain/rhythmSchema';
import type { Database } from '../../domain/domain';
import { markFragmentsUsed, saveDiary } from '../../domain/rhythm';

export function usedFragmentIds(fragments: DiaryFragment[], diaries: Diary[]) {
  const used = new Set(diaries.flatMap(entry => entry.sourceFragments ?? []));
  const existing = new Set(diaries.map(entry => entry.id));
  for (const f of fragments) if (f.usedInDiaryId && existing.has(f.usedInDiaryId)) used.add(f.id);
  return used;
}

export function orderFragments(items: DiaryFragment[]) {
  return [...items].sort(
    (a, b) => a.date.localeCompare(b.date) || Date.parse(a.at) - Date.parse(b.at),
  );
}

/** Preserve explicit diary dates, including a date entered while travelling. */
export function assembleFragments(items: DiaryFragment[]) {
  const ordered = orderFragments(items);
  const sourceFragments = ordered.map(f => f.id);
  const date = ordered[ordered.length - 1]?.date;
  const multipleDays = ordered[0]?.date !== date;
  const content = ordered
    .map(f => [multipleDays ? f.date : '', diaryLocalTime(f.at), f.text].filter(Boolean).join('  '))
    .join('\n\n');
  const error =
    items.length > diaryLimits.sourceFragments
      ? '一次最多选 ' + diaryLimits.sourceFragments + ' 条碎片'
      : content.length > diaryLimits.content
        ? '合并后超过 ' + diaryLimits.content + ' 字，请减少选择'
        : '';
  return { date, content, error, sourceFragments };
}

export function saveFromFragments(
  db: Database,
  items: DiaryFragment[],
  input: Pick<Diary, 'content' | 'tags' | 'moodScore' | 'date'>,
) {
  const current = new Map(db.rhythm?.diaryFragments?.map(f => [f.id, f]));
  const { sourceFragments, error } = assembleFragments(items);
  if (error) throw Error(error);
  if (
    !items.length ||
    items.some(f => {
      const saved = current.get(f.id);
      return !saved || saved.text !== f.text || saved.date !== f.date || saved.at !== f.at;
    })
  )
    throw Error('选择的碎片已变化，请返回重新选择。');
  const result = saveDiary(db, { ...input, mode: 'solo', sourceFragments });
  return { ...result, db: markFragmentsUsed(result.db, sourceFragments, result.entry.id) };
}
