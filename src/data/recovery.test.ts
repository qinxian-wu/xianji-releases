import { beforeEach, expect, it, vi } from 'vitest';
const memory = vi.hoisted(() => new Map<string, string>());
const set = vi.hoisted(() =>
  vi.fn(async ({ key, value }: { key: string; value: string }) => {
    memory.set(key, value);
  }),
);
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: memory.get(key) ?? null })),
    set,
    remove: vi.fn(async ({ key }: { key: string }) => {
      memory.delete(key);
    }),
  },
}));
import { emptyDatabase, saveRecord } from '../domain/domain';
import { persistDatabase } from './storage';
import {
  isPinnedRecovery,
  listRecovery,
  PINNED_KEEP,
  preserveBeforeWrite,
  readRecovery,
  REGULAR_KEEP,
} from './recovery';
import { completeSession, receivePayment, saveProject, saveSession } from '../domain/tutoring';
beforeEach(() => {
  memory.clear();
  set.mockClear();
});
it('恢复自动快照时辅导档案、课时、收款及关联账目一起保留', async () => {
  const project = saveProject(emptyDatabase(), {
    title: '测试档案',
    student: '测试学生',
    category: '课程辅导',
    billingMode: 'hourly',
    hourlyRateCents: 15000,
  });
  const lesson = saveSession(project.db, {
    projectId: project.record.id,
    title: '测试课程',
    start: '2026-10-10T09:00',
    end: '2026-10-10T10:00',
  });
  const completed = completeSession(lesson.db, lesson.record.id, { actualMinutes: 60 }).db;
  const original = receivePayment(completed, {
    sessionId: lesson.record.id,
    amountCents: 5000,
    date: '2026-10-10',
  }).db;
  memory.set('daylist.database.v1', JSON.stringify(original));
  await persistDatabase(emptyDatabase(), '恢复旧公共备份');
  const restored = await readRecovery((await listRecovery())[0].id);
  expect(restored).toEqual(original);
  expect(restored.tutoring.payments[0].transactionId).toBe(restored.transactions[0].id);
});
it('每日快照去重，删除前额外保存，可读取原记录', async () => {
  const original = saveRecord(emptyDatabase(), 'task', { title: '不能丢' }).db;
  memory.set('daylist.database.v1', JSON.stringify(original));
  await persistDatabase(saveRecord(original, 'task', { title: '第二条' }).db);
  await preserveBeforeWrite(JSON.stringify(original), '普通保存');
  expect(await listRecovery()).toHaveLength(1);
  await persistDatabase(emptyDatabase(), '已删除任务');
  expect(await listRecovery()).toHaveLength(2);
  const oldest = (await listRecovery())[1];
  expect((await readRecovery(oldest.id)).tasks[0].title).toBe('不能丢');
});
it('自动备份索引保存失败时，不覆盖当前数据库', async () => {
  const original = JSON.stringify(saveRecord(emptyDatabase(), 'task', { title: '原始记录' }).db);
  memory.set('daylist.database.v1', original);
  set.mockImplementationOnce(async () => {
    throw new Error('disk full');
  });
  await expect(persistDatabase(emptyDatabase(), '删除')).rejects.toThrow();
  expect(memory.get('daylist.database.v1')).toBe(original);
});
it('保留最近 12 份，损坏备份不会被当成空库恢复', async () => {
  for (let i = 0; i < 14; i++)
    await preserveBeforeWrite(JSON.stringify(emptyDatabase()), '恢复前', true);
  expect(await listRecovery()).toHaveLength(12);
  const item = (await listRecovery())[0];
  memory.set(`daylist.recovery.${item.id}`, 'not-json');
  await expect(readRecovery(item.id)).rejects.toThrow();
});
it('升级与迁移前备份单独保留，日常删除快照再多也不会挤掉', async () => {
  await preserveBeforeWrite(JSON.stringify(emptyDatabase()), '升级前备份', true);
  for (let i = 0; i < 20; i++)
    await preserveBeforeWrite(JSON.stringify(emptyDatabase()), '已删除任务前备份', true);
  const list = await listRecovery();
  expect(list.filter(item => item.reason === '升级前备份')).toHaveLength(1);
  expect(list.filter(item => item.reason !== '升级前备份')).toHaveLength(REGULAR_KEEP);
  for (let i = 0; i < 4; i++)
    await preserveBeforeWrite(JSON.stringify(emptyDatabase()), '对话迁移前备份', true);
  const pinned = (await listRecovery()).filter(item => isPinnedRecovery(item.reason));
  expect(pinned).toHaveLength(PINNED_KEEP);
  expect(pinned.every(item => item.reason === '对话迁移前备份')).toBe(true);
});
