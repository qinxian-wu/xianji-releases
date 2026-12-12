import { it, expect } from 'vitest';
import { databaseSchema, emptyDatabase } from '../../domain/domain';
import { addDiaryFragment, removeDiaryFragment } from '../../domain/rhythm';
import { diaryLimits } from '../../domain/diaryLimits';
import { assembleFragments, saveFromFragments, usedFragmentIds } from './fragments';
const a = addDiaryFragment(emptyDatabase(), {
  date: '2026-11-30',
  at: new Date(2026, 10, 30, 21, 7).toISOString(),
  text: '第一行\n第二行',
});
const b = addDiaryFragment(a.db, {
  date: '2026-12-01',
  at: new Date(2026, 11, 1, 9, 18).toISOString(),
  text: '次日摘录',
});
const selected = [b.fragment, a.fragment];
const input = { date: '2026-12-01', content: '整理后的合成正文', moodScore: 3, tags: ['合成'] };
it('跨日选择保持原文段落，按当地时间排序并默认最后一天', () => {
  const draft = assembleFragments(selected);
  expect(draft.content).toBe('2026-11-30  21:07  第一行\n第二行\n\n2026-12-01  09:18  次日摘录');
  expect(draft.date).toBe('2026-12-01');
  expect(draft.sourceFragments).toEqual([a.fragment.id, b.fragment.id]);
  expect(selected[0]).toBe(b.fragment);
});
it('同一天成篇只写时间，原碎片不因预览而变动', () => {
  expect(assembleFragments([a.fragment]).content).toBe('21:07  第一行\n第二行');
  expect(a.fragment.usedInDiaryId).toBeUndefined();
});
it('保存正文与对来源的标记一起通过业务校验，保留原文与关联', () => {
  const result = saveFromFragments(b.db, selected, input);
  const db = databaseSchema.parse(JSON.parse(JSON.stringify(result.db)));
  expect(db.diaries?.[0]).toMatchObject({
    ...input,
    mode: 'solo',
    sourceFragments: [a.fragment.id, b.fragment.id],
  });
  expect(db.rhythm?.diaryFragments?.map(f => f.text)).toEqual([a.fragment.text, b.fragment.text]);
  expect(db.rhythm?.diaryFragments?.every(f => f.usedInDiaryId === result.entry.id)).toBe(true);
  expect(usedFragmentIds(selected, db.diaries!)).toEqual(new Set([a.fragment.id, b.fragment.id]));
});
it('选择后碎片被移除或修改时拒绝保存过期草稿', () => {
  expect(() =>
    saveFromFragments(removeDiaryFragment(b.db, a.fragment.id), selected, input),
  ).toThrow('已变化');
  expect(() => saveFromFragments(b.db, [{ ...a.fragment, text: '后来修改' }], input)).toThrow(
    '已变化',
  );
  expect(b.db.diaries ?? []).toHaveLength(0);
});
it('容量超限提示减少选择，不截断内容，不部分写入', () => {
  const huge = Array.from({ length: 51 }, (_, i) => ({
    ...b.fragment,
    id: String(i),
    text: '字'.repeat(diaryLimits.fragment),
  }));
  expect(assembleFragments(huge).error).toContain('超过');
  expect(assembleFragments(huge).content.length).toBeGreaterThan(diaryLimits.content);
  expect(() => saveFromFragments(b.db, huge, input)).toThrow('超过');
  expect(
    assembleFragments(Array(diaryLimits.sourceFragments + 1).fill(a.fragment)).error,
  ).toContain('最多');
});
it('删除关联日记后原碎片回到未成篇，若有另一篇引用则保留状态', () => {
  const first = saveFromFragments(b.db, [a.fragment], input);
  const second = saveFromFragments(first.db, selected, input);
  const fragments = second.db.rhythm!.diaryFragments!;
  expect(usedFragmentIds(fragments, [first.entry])).toEqual(new Set([a.fragment.id]));
  expect(usedFragmentIds(fragments, []).size).toBe(0);
});
