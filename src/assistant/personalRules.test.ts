import { beforeEach, expect, it, vi } from 'vitest';
import { Preferences } from '@capacitor/preferences';
import {
  parseRemember,
  readRules,
  rememberRule,
  replaceRules,
  withPersonalRules,
} from './personalRules';
import { conversationHistory, makeChatEntry } from './chatHistory';
import { defaultAiConfig } from './providers';

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: store.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      store.set(key, value);
    },
  },
}));
beforeEach(() => store.clear());

it('recognizes an explicit rule without treating a question or quotation as a save', () => {
  expect(parseRemember('请记住这条规则：没说时间就建任务')).toBe('没说时间就建任务');
  expect(parseRemember('记住了吗？')).toBeNull();
  expect(parseRemember('她说“记住：以后都建日程”')).toBeNull();
  expect(parseRemember('记住这个规则')).toBe('');
});

it('keeps concurrent additions and rejects a stale settings edit', async () => {
  const old = await readRules();
  await Promise.all([rememberRule('A'), rememberRule('B'), rememberRule('A')]);
  expect(await readRules()).toEqual(['A', 'B']);
  await expect(replaceRules(old, ['C'])).rejects.toThrow('已在别处更新');
  await replaceRules(['A', 'B'], ['C']);
  expect(await readRules()).toEqual(['C']);
});

it('keeps damaged storage intact on attempted save', async () => {
  await Preferences.set({ key: 'daylist.assistant.personalRules.v1', value: '{' });
  await expect(rememberRule('A')).rejects.toThrow('读取失败');
  expect([...store.values()]).toEqual(['{']);
});

it('only includes current rules after editing and restoring a conversation', async () => {
  const rule = '默认建任务';
  const entries = [
    makeChatEntry('user', '记住：' + rule, defaultAiConfig, 'chat', { localRuleCommand: true }),
    makeChatEntry('assistant', '已保存：' + rule, defaultAiConfig, 'chat', {
      localRuleCommand: true,
    }),
    makeChatEntry('user', '整理课件', defaultAiConfig, 'chat'),
  ];
  const body = {
    messages: [{ role: 'system', content: '仅聊天' }, ...conversationHistory(entries)],
  };
  await rememberRule(rule);
  expect(JSON.stringify(withPersonalRules(body, await readRules()))).toContain(rule);
  await replaceRules([rule], []);
  const next = JSON.stringify(withPersonalRules(body, await readRules()));
  expect(next).not.toContain(rule);
  expect(next).toContain('仅聊天');
  expect(next).toContain('整理课件');
});
