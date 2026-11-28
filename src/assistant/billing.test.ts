import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chargeCall,
  costText,
  meterTransport,
  readUsage,
  summarizeCharges,
  tariff,
} from './billing';
import type { CallCharge } from './billing';
import { getDeepSeekBalance } from './balance';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { emptyDatabase } from '../domain/domain';
import { runAgent } from './agent';

vi.mock('@capacitor/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@capacitor/core')>()),
  Capacitor: {
    getPlatform: vi.fn().mockReturnValue('web'),
    isNativePlatform: vi.fn().mockReturnValue(false),
  },
  CapacitorHttp: { get: vi.fn() },
}));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
const config = { provider: 'deepseek', model: 'deepseek-flash' } as const;
const saturday = Date.parse('2026-10-10T10:00:00+08:00');
const usage = {
  prompt_tokens: 1000,
  completion_tokens: 100,
  prompt_cache_hit_tokens: 200,
  prompt_cache_miss_tokens: 800,
};
const final = { usage, choices: [{ finish_reason: 'stop', message: { content: '已完成' } }] };
describe('按指令归集模型费用', () => {
  it('DeepSeek 命中缓存不重复计费；思考用量不再重复加到输出', () => {
    const response = { usage: { ...usage, completion_tokens_details: { reasoning_tokens: 90 } } };
    const charge = chargeCall(response, config, {}, saturday);
    expect(charge.min).toBeCloseTo(0.001204, 10);
    expect(charge.max).toBe(charge.min);
    expect(charge.usage?.output).toBe(100);
  });
  it('兼容标准缓存字段，缓存缺失时给费用范围', () => {
    expect(
      readUsage({
        usage: {
          prompt_tokens: 1000,
          completion_tokens: 100,
          prompt_tokens_details: { cached_tokens: 200 },
        },
      })?.cached,
    ).toBe(200);
    const charge = chargeCall(
      { usage: { prompt_tokens: 1000, completion_tokens: 100 } },
      config,
      {},
      saturday,
    );
    expect(charge.min).toBeCloseTo(0.00042);
    expect(charge.max).toBeCloseTo(0.0014);
  });
  it('拒绝负数、越界或相互矛盾的缓存统计', () => {
    for (const broken of [
      { ...usage, prompt_tokens: -1 },
      { ...usage, prompt_cache_hit_tokens: 1001 },
      { ...usage, prompt_cache_miss_tokens: 700 },
      { ...usage, completion_tokens: Infinity },
    ])
      expect(readUsage({ usage: broken })).toBeNull();
  });
  it('输入0输出0有效，缺失用量绝不展示免费', () => {
    expect(readUsage({ usage: { prompt_tokens: 0, completion_tokens: 0 } })).not.toBeNull();
    expect(costText([chargeCall({}, config, {}, saturday)])).toContain('费用未知');
  });
  it('工作日可能的高峰时段给区间，周末和午间使用空闲价', () => {
    expect(tariff(config, {}, 0, Date.parse('2026-10-12T10:00:00+08:00'))?.rates).toHaveLength(2);
    expect(tariff(config, {}, 0, Date.parse('2026-10-12T13:00:00+08:00'))?.rates).toHaveLength(1);
    expect(tariff(config, {}, 0, saturday)?.rates).toHaveLength(1);
    expect(
      tariff(
        config,
        {},
        0,
        Date.parse('2026-10-12T08:59:59+08:00'),
        Date.parse('2026-10-12T09:00:01+08:00'),
      )?.rates,
    ).toHaveLength(2);
  });
  it('千问按每个请求输入长度而非累计用量选档', () => {
    const qwen = { provider: 'qwen', model: 'qwen-plus' } as const;
    expect(tariff(qwen, {}, 128000)?.rates[0].input).toBe(0.8);
    expect(tariff(qwen, {}, 128001)?.rates[0].input).toBe(2.4);
    expect(tariff(qwen, {}, 256001)?.rates[0].output).toBe(48);
  });
  it('未知模型不套用其他型号价格，自定义单价按服务/模型隔离', () => {
    const custom = { ...config, model: 'custom-model' };
    expect(tariff(custom)).toBeNull();
    expect(costText([chargeCall(final, custom, {}, saturday)])).toContain('未设置单价');
    const prices = {
      'deepseek/custom-model': { currency: 'USD' as const, input: 2, cached: 1, output: 3 },
    };
    expect(chargeCall(final, custom, prices, saturday).min).toBeCloseTo(0.0021);
    expect(tariff({ ...custom, provider: 'qwen' }, prices)).toBeNull();
  });
  it('真实 Agent 工具循环归集全部请求，工具写入仍能正常提交', async () => {
    const calls: CallCharge[] = [];
    const transport = vi
      .fn()
      .mockResolvedValueOnce({
        usage,
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'one',
                  type: 'function',
                  function: {
                    name: 'create_task',
                    arguments: JSON.stringify({ title: '费用归集测试', category: '工作' }),
                  },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce(final);
    const result = await runAgent({
      db: emptyDatabase(),
      text: '添加任务',
      apiKey: 'test-only',
      ...config,
      transport: meterTransport(transport, config, {}, c => calls.push(c)),
    });
    expect(result.receipts).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(summarizeCharges(calls)).toMatchObject({
      input: 2000,
      output: 200,
      cached: 400,
      missing: 0,
    });
  });
  it('中途网络失败仍显示已知费用并标出未知调用，不提交暂存记录', async () => {
    const calls: CallCharge[] = [];
    const original = emptyDatabase();
    const transport = vi
      .fn()
      .mockResolvedValueOnce({
        usage,
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'one',
                  type: 'function',
                  function: {
                    name: 'create_task',
                    arguments: JSON.stringify({ title: '不得保存', category: '工作' }),
                  },
                },
              ],
            },
          },
        ],
      })
      .mockRejectedValueOnce(new Error('offline'));
    await expect(
      runAgent({
        db: original,
        text: '添加任务',
        apiKey: 'test-only',
        ...config,
        transport: meterTransport(transport, config, {}, c => calls.push(c)),
      }),
    ).rejects.toThrow('offline');
    expect(original.tasks).toHaveLength(0);
    expect(summarizeCharges(calls)).toMatchObject({ calls: 2, missing: 1, priced: 1 });
    expect(costText(calls)).toContain('已知部分估算');
  });
  it('输出截断时仍保留接口返回的费用', async () => {
    const calls: CallCharge[] = [];
    await expect(
      runAgent({
        db: emptyDatabase(),
        text: '你好',
        apiKey: 'test-only',
        ...config,
        transport: meterTransport(
          async () => ({
            ...final,
            choices: [{ finish_reason: 'length', message: { content: '未完' } }],
          }),
          config,
          {},
          c => calls.push(c),
        ),
      }),
    ).rejects.toThrow('回复未完成');
    expect(calls[0].min).not.toBeNull();
  });
});
describe('官方余额查询', () => {
  const result = {
    is_available: true,
    balance_infos: [
      {
        currency: 'CNY',
        total_balance: '12.3456',
        granted_balance: '2',
        topped_up_balance: '10.3456',
      },
    ],
  };
  it('安卓直接请求 DeepSeek 官方 GET 接口并保留精度', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(CapacitorHttp.get).mockResolvedValue({
      status: 200,
      data: result,
      headers: {},
      url: '',
    });
    expect(await getDeepSeekBalance('test-only')).toEqual(result);
    expect(CapacitorHttp.get).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://api.deepseek.com/user/balance',
        headers: { Authorization: 'Bearer test-only' },
      }),
    );
  });
  it('没有 Key 不请求；401 不泄露服务返回内容', async () => {
    await expect(getDeepSeekBalance(' ')).rejects.toThrow('先填写');
    expect(CapacitorHttp.get).not.toHaveBeenCalled();
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(CapacitorHttp.get).mockResolvedValue({
      status: 401,
      data: 'sensitive-echo',
      headers: {},
      url: '',
    });
    await expect(getDeepSeekBalance('test-only')).rejects.toThrow('Key 无效');
  });
  it('无效余额不显示为零', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(CapacitorHttp.get).mockResolvedValue({
      status: 200,
      data: { is_available: true, balance_infos: [] },
      headers: {},
      url: '',
    });
    await expect(getDeepSeekBalance('test-only')).rejects.toThrow('未返回有效数据');
  });
  it('浏览器使用同源开发代理，不发送请求到其他供应商', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
    const fetcher = vi.fn().mockResolvedValue({ status: 200, json: async () => result });
    vi.stubGlobal('fetch', fetcher);
    await getDeepSeekBalance('test-only');
    expect(fetcher).toHaveBeenCalledWith(
      '/deepseek/user/balance',
      expect.objectContaining({ headers: { Authorization: 'Bearer test-only' } }),
    );
  });
});
