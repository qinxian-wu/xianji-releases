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
vi.mock('./recovery', () => ({ preserveBeforeWrite: vi.fn(async () => {}) }));
vi.mock('../native/reminders', () => ({ syncReminders: vi.fn(async () => {}) }));
import { Preferences } from '@capacitor/preferences';
import { preserveBeforeWrite } from './recovery';
import { loadDatabase } from './storage';
import { emptyDatabase } from '../domain/domain';
import { saveProject } from '../domain/tutoring';
import { version } from '../../package.json';
const key = 'daylist.database.v1';
beforeEach(() => {
  memory.clear();
  vi.clearAllMocks();
  memory.set('daylist.dataAppVersion', version);
});
function old() {
  const db = saveProject(emptyDatabase(), {
    title: '迁移用合成档案',
    student: '测试同学',
    organization: '江南研学长',
    category: '保研辅导',
    billingMode: 'manual',
  }).db;
  const text = JSON.stringify(db);
  memory.set(key, text);
  return text;
}
it('先完整备份旧库，再一次保存改名、标记及撤销记录，二次启动不再写入', async () => {
  const raw = old();
  memory.set('daylist.ai.v2', 'unrelated-settings');
  const db = await loadDatabase();
  expect(preserveBeforeWrite).toHaveBeenCalledWith(raw, '接单来源更名前备份', true);
  expect(db.tutoring.projects[0].organization).toBe('研学长');
  expect(db.tutoringSourceNameUpdated).toBe(true);
  expect(db.operationHistory).toHaveLength(1);
  expect(JSON.parse(memory.get(key)!)).toEqual(db);
  expect(vi.mocked(preserveBeforeWrite).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(Preferences.set).mock.invocationCallOrder[0],
  );
  vi.mocked(Preferences.set).mockClear();
  expect(await loadDatabase()).toEqual(db);
  expect(Preferences.set).not.toHaveBeenCalled();
  expect(memory.get('daylist.ai.v2')).toBe('unrelated-settings');
});
it('迁移备份失败或保存失败停止加载，旧库原文保留而不是初始化空库', async () => {
  const raw = old();
  vi.mocked(preserveBeforeWrite).mockRejectedValueOnce(Error('backup full'));
  await expect(loadDatabase()).rejects.toThrow('backup full');
  expect(memory.get(key)).toBe(raw);
  expect(Preferences.set).not.toHaveBeenCalled();
  vi.mocked(Preferences.set).mockRejectedValueOnce(Error('write full'));
  await expect(loadDatabase()).rejects.toThrow('write full');
  expect(memory.get(key)).toBe(raw);
  expect((await loadDatabase()).tutoring.projects).toHaveLength(1);
});
