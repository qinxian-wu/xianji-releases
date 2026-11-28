import { afterEach, describe, expect, it, vi } from 'vitest';
import { CapacitorHttp, Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { createTransport } from './aiTransport';
import {
  defaultAiConfig,
  parseSavedAiConfig,
  providers,
  providerIds,
  providerBody,
} from './providers';
import { persistAiConfig } from '../data/storage';
import { emptyDatabase } from '../domain/domain';
import { runAgent } from './agent';
import type { Transport } from './agent';

vi.mock('@capacitor/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@capacitor/core')>()),
  Capacitor: {
    getPlatform: vi.fn().mockReturnValue('web'),
    isNativePlatform: vi.fn().mockReturnValue(false),
  },
  CapacitorHttp: { post: vi.fn() },
}));
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: vi.fn(), set: vi.fn() } }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
describe('免费服务与配置迁移', () => {
  it('新安装默认免费模型，升级保留原 DeepSeek 模型，已保存的服务优先', () => {
    expect(parseSavedAiConfig(null, null)).toEqual(defaultAiConfig);
    expect(parseSavedAiConfig(null, 'deepseek-flash')).toEqual({
      provider: 'deepseek',
      model: 'deepseek-flash',
    });
    expect(parseSavedAiConfig(JSON.stringify(defaultAiConfig), 'deepseek-flash')).toEqual(
      defaultAiConfig,
    );
    expect(parseSavedAiConfig('{broken', null)).toEqual(defaultAiConfig);
  });
  it('拒绝免费入口使用付费模型或未知服务', () => {
    expect(() => createTransport({ provider: 'zhipu', model: 'glm-4.7' } as never)).toThrow();
    expect(() => createTransport({ provider: 'untrusted', model: 'anything' } as never)).toThrow();
  });
  it('持久化配置只写服务和模型，不包含 Key 或修改记录', async () => {
    const set = vi.spyOn(Preferences, 'set').mockResolvedValue();
    await persistAiConfig({ ...defaultAiConfig, apiKey: 'test-never-persist' } as never);
    expect(set).toHaveBeenCalledExactlyOnceWith({
      key: 'daylist.ai.v2',
      value: JSON.stringify(defaultAiConfig),
    });
  });
  it.each(providerIds)('安卓 %s 请求只到对应官方接口并使用对应模型', async provider => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const post = vi
      .spyOn(CapacitorHttp, 'post')
      .mockResolvedValue({ status: 200, data: { choices: [] }, headers: {}, url: '' });
    const config = { provider, model: providers[provider].defaultModel };
    await createTransport(config as typeof defaultAiConfig)(
      { model: 'untrusted-paid-model', messages: [] },
      `test-${provider}`,
    );
    expect(post).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: providers[provider].endpoint,
        headers: expect.objectContaining({ Authorization: `Bearer test-${provider}` }),
        data: expect.objectContaining({ model: providers[provider].defaultModel }),
      }),
    );
  });
  it('按平台选择参数，保留工具定义，MiniMax 不错误关闭思考', () => {
    const body = { messages: [], tools: [{ type: 'function' }], thinking: { type: 'disabled' } };
    expect(providerBody({ provider: 'qwen', model: 'qwen-plus' }, body)).toEqual({
      messages: [],
      tools: body.tools,
      model: 'qwen-plus',
      enable_thinking: false,
    });
    expect(providerBody({ provider: 'minimax', model: 'MiniMax-M2.7' }, body)).toEqual({
      messages: [],
      tools: body.tools,
      model: 'MiniMax-M2.7',
      reasoning_split: true,
      max_tokens: 8192,
    });
    expect(providerBody({ provider: 'kimi', model: 'kimi-k3' }, body)).toMatchObject({
      reasoning_effort: 'low',
      max_tokens: 8192,
    });
  });
  it('智谱繁忙最多重试两次，仍是同一免费服务', async () => {
    vi.useFakeTimers();
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const post = vi
      .spyOn(CapacitorHttp, 'post')
      .mockResolvedValue({ status: 429, data: { error: { code: '1305' } }, headers: {}, url: '' });
    const result = expect(createTransport(defaultAiConfig)({}, 'test')).rejects.toThrow('繁忙');
    await vi.runAllTimersAsync();
    await result;
    expect(post).toHaveBeenCalledTimes(3);
    post.mock.calls.forEach(([request]) =>
      expect(request).toMatchObject({
        url: providers.zhipu.endpoint,
        data: { model: 'glm-4.7-flash' },
      }),
    );
  });
  it('MiniMax HTTP 200 内业务错误不能当成连接成功', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(CapacitorHttp, 'post').mockResolvedValue({
      status: 200,
      data: { base_resp: { status_code: 1004 } },
      headers: {},
      url: '',
    });
    await expect(
      createTransport({ provider: 'minimax', model: 'MiniMax-M2.7' })({}, 'test'),
    ).rejects.toThrow('1004');
  });
  it.each(providerIds)('%s 多轮工具调用实际保留类别与推理字段', async provider => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const details = [{ type: 'reasoning.text', text: 'test reasoning', id: 'r1' }];
    const post = vi
      .spyOn(CapacitorHttp, 'post')
      .mockResolvedValueOnce({
        status: 200,
        headers: {},
        url: '',
        data: {
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                content: null,
                reasoning_content: 'test reasoning',
                reasoning_details: details,
                tool_calls: [
                  {
                    id: 't1',
                    type: 'function',
                    function: {
                      name: 'create_task',
                      arguments: JSON.stringify({ title: '周报', category: '工作' }),
                    },
                  },
                ],
              },
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: {},
        url: '',
        data: {
          choices: [{ finish_reason: 'stop', message: { content: '已记下', tool_calls: null } }],
        },
      });
    const result = await runAgent({
      provider,
      model: providers[provider].defaultModel,
      db: emptyDatabase(),
      text: '添加周报任务',
      apiKey: 'test',
    });
    expect(result.db.tasks[0].category).toBe('工作');
    expect(post.mock.calls[1][0].data.messages).toContainEqual(
      expect.objectContaining({
        role: 'assistant',
        reasoning_content: 'test reasoning',
        reasoning_details: details,
      }),
    );
    expect(post.mock.calls[1][0].data.messages).toContainEqual(
      expect.objectContaining({ role: 'tool', tool_call_id: 't1' }),
    );
  });
  it('免费服务限流时立即报错，不重试也不调用付费服务', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const post = vi
      .spyOn(CapacitorHttp, 'post')
      .mockResolvedValue({ status: 429, data: {}, headers: {}, url: '' });
    await expect(createTransport(defaultAiConfig)({}, 'test')).rejects.toThrow('限流');
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0].url).toBe(providers.zhipu.endpoint);
  });
  it('没有 Key 时不发送请求', async () => {
    const post = vi.spyOn(CapacitorHttp, 'post');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(createTransport(defaultAiConfig)({}, ' ')).rejects.toThrow('填写智谱');
    expect(post).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('浏览器开发预览路由与安卓使用相同服务和模型', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    const fetch = vi.fn().mockResolvedValue({ status: 200, json: async () => ({ choices: [] }) });
    vi.stubGlobal('fetch', fetch);
    await createTransport(defaultAiConfig)({}, 'test-web');
    expect(fetch.mock.calls[0][0]).toBe(providers.zhipu.devEndpoint);
    expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('glm-4.7-flash');
  });
  it('GLM 多轮工具调用能暂存账目并返回操作回执', async () => {
    const transport = vi
      .fn<Transport>()
      .mockResolvedValueOnce({
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'glm-call-1',
                  type: 'function',
                  function: {
                    name: 'create_transaction',
                    arguments: JSON.stringify({
                      title: '午餐',
                      amountCents: 2810,
                      kind: 'expense',
                      category: '餐饮',
                      date: '2026-10-10',
                    }),
                  },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [{ finish_reason: 'stop', message: { content: '已记下这笔午餐。' } }],
      });
    const db = emptyDatabase();
    const result = await runAgent({
      ...defaultAiConfig,
      db,
      text: '记午餐 28.10 元',
      apiKey: 'test',
      transport,
    });
    expect(result.db.transactions[0].amountCents).toBe(2810);
    expect(result.receipts).toEqual([
      { kind: 'transaction', title: '午餐', operation: 'create', category: '餐饮' },
    ]);
    expect(db.transactions).toHaveLength(0);
    expect(transport.mock.calls[0][0]).toMatchObject({
      model: 'glm-4.7-flash',
      thinking: { type: 'disabled' },
      stream: false,
    });
    expect(transport.mock.calls[1][0].messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'tool', tool_call_id: 'glm-call-1' }),
      ]),
    );
  });
  it.each(['sensitive', 'network_error'])(
    'GLM 返回 %s 时不提交此前暂存的更改',
    async finish_reason => {
      const transport = vi
        .fn<Transport>()
        .mockResolvedValueOnce({
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    id: '1',
                    type: 'function',
                    function: { name: 'create_task', arguments: '{"title":"暂存"}' },
                  },
                ],
              },
            },
          ],
        })
        .mockResolvedValueOnce({ choices: [{ finish_reason, message: { content: '未完成' } }] });
      const db = emptyDatabase();
      await expect(
        runAgent({ ...defaultAiConfig, db, text: '加个任务', apiKey: 'test', transport }),
      ).rejects.toThrow('未保存');
      expect(db.tasks).toHaveLength(0);
    },
  );
});
