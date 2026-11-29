import { describe, expect, it } from 'vitest';
import { databaseSchema, emptyDatabase } from './domain';
import { addDiaryFragment, saveDiary, upsertDraftSession } from './rhythm';
import { diaryLimits } from './diaryLimits';
import { diaryFragmentSchema, diaryMessageSchema } from './rhythmSchema';

describe('长日记与碎片容量', () => {
  it('4000字多段碎片及20万字正文经保存、备份解析仍完整', () => {
    const text = '合成段落。\n'.repeat(800).slice(0, diaryLimits.fragment - 1) + '末';
    const fragment = addDiaryFragment(emptyDatabase(), { date: '2026-11-30', text });
    const content = '字'.repeat(diaryLimits.content - 1) + '末';
    const saved = saveDiary(fragment.db, { date: '2026-11-30', content, moodScore: 3, tags: [] });
    const restored = databaseSchema.parse(JSON.parse(JSON.stringify(saved.db)));
    expect(restored.rhythm!.diaryFragments![0].text).toBe(text);
    expect(restored.diaries![0].content).toBe(content);
    expect(() => diaryFragmentSchema.parse({ ...fragment.fragment, text: text + '超' })).toThrow(
      '4000',
    );
  });
  it('保留超过旧2000条的碎片与超过旧100条的捕捉细节', () => {
    const first = addDiaryFragment(emptyDatabase(), { date: '2026-11-30', text: '合成记录' });
    first.db.rhythm!.diaryFragments = Array.from({ length: 2100 }, (_, i) => ({
      ...first.fragment,
      id: `f${i}`,
    }));
    const next = addDiaryFragment(first.db, { date: '2026-11-30', text: '最后一段' }).db;
    expect(next.rhythm!.diaryFragments).toHaveLength(2101);
    const draft = upsertDraftSession(next, {
      id: 'draft',
      date: '2026-11-30',
      personaId: 'gentle-friend',
      messages: [],
      capturedNotes: Array.from({ length: 110 }, (_, i) => ({
        id: `n${i}`,
        text: '字'.repeat(2000),
        at: '2026-11-30T12:00:00Z',
      })),
      createdAt: '',
      updatedAt: '',
    });
    expect(
      databaseSchema.parse(JSON.parse(JSON.stringify(draft))).rhythm!.diaryDraftSessions![0]
        .capturedNotes,
    ).toHaveLength(110);
  });
  it('旧版单次计费与新版两次计费消息均能恢复', () => {
    const charge = {
      usage: { input: 10, output: 20, cached: null },
      min: null,
      max: null,
      currency: 'CNY',
      note: '合成',
    };
    const message = { id: 'm', role: 'assistant', content: '回应', at: '' };
    expect(diaryMessageSchema.parse({ ...message, charge }).charge).toEqual(charge);
    expect(
      diaryMessageSchema.parse({ ...message, charges: [charge, charge] }).charges,
    ).toHaveLength(2);
  });
});
