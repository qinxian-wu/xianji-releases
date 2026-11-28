import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat } from './aiStream';
import { defaultAiConfig } from './providers';
import type { CallCharge } from './billing';

afterEach(() => vi.unstubAllGlobals());
const config = { ...defaultAiConfig, provider: 'deepseek' as const, model: 'deepseek-flash' };
const messages = [{ role: 'user', content: '合成测试内容' }];

describe('日记流式计费端到端解析', () => {
  it('标准 SSE usage 经完整请求链进入费用统计，并申请 usage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          [
            'data: {"choices":[{"delta":{"content":"合成回复"},"finish_reason":"stop"}]}',
            'data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":30,"prompt_cache_hit_tokens":20}}',
            'data: [DONE]',
            '',
          ].join('\n'),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const charges: CallCharge[] = [];
    expect(
      await streamChat(config, 'synthetic', messages, new AbortController().signal, () => {}, {
        onCharge: charge => charges.push(charge),
      }),
    ).toBe('合成回复');
    expect(charges).toHaveLength(1);
    expect(charges[0].usage).toEqual({ input: 120, output: 30, cached: 20 });
    expect(charges[0].min).toBeGreaterThan(0);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).stream_options.include_usage).toBe(true);
  });

  it('没有 usage 的返回保留未知费用，不当作零消耗', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            'data: {"choices":[{"delta":{"content":"收到"},"finish_reason":"stop"}]}\ndata: [DONE]\n',
          ),
        ),
    );
    const onCharge = vi.fn();
    await streamChat(config, 'synthetic', messages, new AbortController().signal, () => {}, {
      onCharge,
    });
    expect(onCharge.mock.calls[0][0]).toMatchObject({ usage: null, min: null, max: null });
  });

  it('中断连接仍保留已返回用量且只记录一次', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            'data: {"choices":[{"delta":{"content":"部分回复"}}],"usage":{"prompt_tokens":50,"completion_tokens":10}}\n',
          ),
        ),
    );
    const onCharge = vi.fn();
    await expect(
      streamChat(config, 'synthetic', messages, new AbortController().signal, () => {}, {
        onCharge,
      }),
    ).rejects.toThrow('连接中断');
    expect(onCharge).toHaveBeenCalledTimes(1);
    expect(onCharge.mock.calls[0][0].usage).toEqual({ input: 50, output: 10, cached: null });
  });

  it('已经停止的请求不联网、不计费', async () => {
    const fetchMock = vi.fn(),
      onCharge = vi.fn(),
      controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      streamChat(config, 'synthetic', messages, controller.signal, () => {}, { onCharge }),
    ).rejects.toThrow('停止');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onCharge).not.toHaveBeenCalled();
  });
});
