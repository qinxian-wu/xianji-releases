import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatWithDiary, dialogueDraftRequest } from './diaryAi';
import { providerBody, defaultAiConfig } from './providers';
import { emptyDatabase } from '../domain/domain';
import { dailySnapshot } from '../domain/rhythm';
import type { CallCharge } from './billing';

const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
const request = {
  messages: [
    { role: 'system', content: '合成人格' },
    { role: 'user', content: '只是想聊聊' },
  ],
};
function response(text: string, complete = true) {
  return new Response(
    [
      'data: {"choices":[{"delta":{"reasoning_content":"合成推理不应展示"}}]}',
      `data: ${JSON.stringify({ choices: [{ delta: { content: text }, ...(complete ? { finish_reason: 'stop' } : {}) }], usage: { prompt_tokens: 100, completion_tokens: 30 } })}`,
      ...(complete ? ['data: [DONE]'] : []),
      '',
    ].join('\n'),
  );
}
afterEach(() => vi.unstubAllGlobals());

describe('人物对话真实思考与复核', () => {
  it('两次请求均启用推理，仅输出复核后正文且计入两次费用', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response('候选回应'))
      .mockResolvedValueOnce(response('最终回应'));
    vi.stubGlobal('fetch', fetch);
    const onText = vi.fn(),
      stages: string[] = [],
      charges: CallCharge[] = [];
    expect(
      await chatWithDiary(config, 'synthetic', request, new AbortController().signal, onText, {
        onCharge: charge => charges.push(charge),
        onStage: stage => stages.push(stage),
      }),
    ).toBe('最终回应');
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [, init] of fetch.mock.calls)
      expect(JSON.parse(init.body)).toMatchObject({
        model: config.model,
        thinking: { type: 'enabled' },
        reasoning_effort: 'high',
        max_tokens: 16000,
      });
    expect(JSON.parse(fetch.mock.calls[1][1].body).messages[0].content).toContain('候选回应');
    expect(onText.mock.calls.flat()).toEqual(['最终回应']);
    expect(stages).toEqual(['正在认真想一想', '正在斟酌回应', '正在回复']);
    expect(charges).toHaveLength(2);
    expect(charges.every(c => c.usage?.output === 30)).toBe(true);
  });
  it('第一阶段完成后停止，不启动第二次请求，已发生费用仍记录', async () => {
    const controller = new AbortController(),
      charges: CallCharge[] = [];
    const fetch = vi.fn().mockResolvedValueOnce(response('不显示的候选'));
    vi.stubGlobal('fetch', fetch);
    const onText = vi.fn();
    await expect(
      chatWithDiary(config, 'synthetic', request, controller.signal, onText, {
        onCharge: charge => {
          charges.push(charge);
          controller.abort();
        },
      }),
    ).rejects.toThrow('停止');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onText).not.toHaveBeenCalled();
    expect(charges).toHaveLength(1);
  });
  it('复核中断保留最终阶段的部分正文，不回退泄露候选，费用不丢失', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response('内部候选'))
      .mockResolvedValueOnce(response('最终部分', false));
    vi.stubGlobal('fetch', fetch);
    const onText = vi.fn(),
      charges: CallCharge[] = [];
    await expect(
      chatWithDiary(config, 'synthetic', request, new AbortController().signal, onText, {
        onCharge: charge => charges.push(charge),
      }),
    ).rejects.toThrow('中断');
    expect(onText.mock.calls.flat()).toEqual(['最终部分']);
    expect(charges).toHaveLength(2);
  });
  it('预先取消不联网，其他服务仍使用已选模型且只请求一次', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response('单次回应'));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    controller.abort();
    await expect(
      chatWithDiary(config, 'synthetic', request, controller.signal, () => {}),
    ).rejects.toThrow('停止');
    expect(fetch).not.toHaveBeenCalled();
    await chatWithDiary(
      defaultAiConfig,
      'synthetic',
      request,
      new AbortController().signal,
      () => {},
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe(defaultAiConfig.model);
    expect(providerBody(config, { thinking: { type: 'enabled' } }).thinking).toEqual({
      type: 'disabled',
    });
  });
  it('1.6万字输入完整进入请求，长消息仍在最近历史中', () => {
    const long = '字'.repeat(16000 - 1) + '末';
    const req = dialogueDraftRequest({
      session: {
        id: 'draft',
        date: '2026-11-30',
        personaId: 'gentle-friend',
        messages: [
          { id: 'm', role: 'user', content: long, status: 'complete', at: '', references: [] },
        ],
        capturedNotes: [],
        createdAt: '',
        updatedAt: '',
      },
      snapshot: dailySnapshot(emptyDatabase(), '2026-11-30'),
      diaries: [],
      fragments: [],
      question: long,
      hideMoney: true,
    });
    expect(req.messages.at(-1)!.content).toBe(long);
    expect(req.messages.at(-2)!.content).toBe(long);
  });
  it('大量长细节限制单次模型上下文并告知截取，本机原文保持完整', () => {
    const notes = Array.from({ length: 400 }, (_, i) => ({
      id: `n${i}`,
      text: '字'.repeat(2000),
      at: '',
    }));
    const request = dialogueDraftRequest({
      session: {
        id: 'draft',
        date: '2026-11-30',
        personaId: 'gentle-friend',
        messages: [],
        capturedNotes: notes,
        createdAt: '',
        updatedAt: '',
      },
      snapshot: dailySnapshot(emptyDatabase(), '2026-11-30'),
      diaries: [],
      fragments: [],
      question: '继续聊',
      hideMoney: true,
    });
    expect(request.truncated).toBe(true);
    expect(JSON.stringify(request.messages).length).toBeLessThan(50000);
    expect(request.messages[1].content).toContain('完整记录仍保存在本机');
    expect(notes).toHaveLength(400);
    expect(notes[399].text).toHaveLength(2000);
  });
});
