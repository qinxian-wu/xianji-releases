import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: store.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      store.set(key, value);
    }),
  },
}));

import { loadNavPins, navLayout, persistNavPins } from './navItems';

describe('底栏常驻快捷位与排序', () => {
  beforeEach(() => store.clear());

  it('无自定义置顶时保持默认模块顺序并折叠超过 6 槽的入口到更多', () => {
    const layout = navLayout(['tasks', 'calendar', 'ledger', 'tutoring', 'rhythm', 'diary']);
    expect(layout.visible).toEqual(['today', 'tasks', 'calendar', 'ledger', 'tutoring']);
    expect(layout.overflow).toEqual(['rhythm', 'diary']);
  });

  it('置顶模块优先进入底栏前四位，自动去重且过滤已关闭模块', () => {
    const layout = navLayout(
      ['tasks', 'calendar', 'ledger', 'tutoring', 'rhythm', 'diary'],
      ['diary', 'rhythm', 'fitness', 'diary'],
    );
    expect(layout.visible).toEqual(['today', 'diary', 'rhythm', 'tasks', 'calendar']);
    expect(layout.overflow).toEqual(['ledger', 'tutoring']);
  });

  it('旧版置顶含已移除模块时，保留其他项目原顺序', async () => {
    store.set('daylist.navPins.v1', JSON.stringify(['diary', 'focus', 'ledger', 'tasks']));
    expect(await loadNavPins()).toEqual(['diary', 'ledger', 'tasks']);
  });
  it('持久化与读取自定义置顶顺序', async () => {
    expect(await loadNavPins()).toEqual([]);
    await persistNavPins(['diary', 'rhythm', 'tasks', 'ledger', 'fitness']);
    expect(await loadNavPins()).toEqual(['diary', 'rhythm', 'tasks', 'ledger']);
  });
});
