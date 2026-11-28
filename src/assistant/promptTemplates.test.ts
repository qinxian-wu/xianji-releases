import { beforeEach, expect, it, vi } from 'vitest';
const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: memory.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      memory.set(key, value);
    }),
  },
}));
import { Preferences } from '@capacitor/preferences';
import { loadPromptTemplates, savePromptTemplates } from './promptTemplates';
beforeEach(() => {
  memory.clear();
  vi.clearAllMocks();
});
it('内置指令可编辑保存重读，删除全部后不自动补回', async () => {
  const rows = await loadPromptTemplates();
  expect(rows.some(row => row.title === '下课登记')).toBe(true);
  rows[0].text = '自定义内容';
  await savePromptTemplates(rows);
  expect((await loadPromptTemplates())[0].text).toBe('自定义内容');
  await savePromptTemplates([]);
  expect(await loadPromptTemplates()).toEqual([]);
});
it('非法内容和保存失败保留旧指令', async () => {
  const original = await loadPromptTemplates();
  await savePromptTemplates(original);
  await expect(savePromptTemplates([{ id: 'x', title: '', text: '内容' }])).rejects.toThrow();
  vi.mocked(Preferences.set).mockRejectedValueOnce(Error('磁盘满'));
  await expect(savePromptTemplates([])).rejects.toThrow('磁盘满');
  expect(await loadPromptTemplates()).toEqual(original);
});
it('损坏存储明确报错，不覆盖成默认库', async () => {
  memory.set('daylist.promptTemplates.v1', 'broken');
  await expect(loadPromptTemplates()).rejects.toThrow('原内容已保留');
  expect(memory.get('daylist.promptTemplates.v1')).toBe('broken');
});
