import { describe, expect, it, vi } from 'vitest';
import { emptyDatabase } from '../domain/domain';
import { addDiaryFragment, dailySnapshot, saveDiary } from '../domain/rhythm';
import { builtInDiaryPersonas, defaultDiaryWritingRules } from '../domain/diaryPersonas';
import { defaultAiConfig } from './providers';
import { ChatStreamParser } from './aiStream';
import { buildDialogueContext, buildDiarySystemPrompt, selectStyleSamples } from './diaryMemory';
import {
  captureDialogueDetails,
  composeDiaryFromDialogue,
  dialogueDraftRequest,
  diaryRequest,
  extractIdeaFromDialogue,
  extractStyleMemories,
  ideaDraftRequest,
  summarizeDiary,
} from './diaryAi';
import type { Transport } from './aiTransport';

const day = '2026-11-28';

describe('日记 2.0 AI 能力、风格保真与计费统计', () => {
  it('流式解析记录 SSE token usage', () => {
    const parser = new ChatStreamParser(() => {});
    parser.push('data: {"choices":[{"delta":{"content":"收到"}}]}\n');
    parser.push(
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":120,"completion_tokens":45,"prompt_tokens_details":{"cached_tokens":20}}}\n',
    );
    parser.push('data: [DONE]\n');
    expect(parser.finish()).toBe('收到');
    expect(parser.usage).toEqual({ input: 120, output: 45, cached: 20 });
  });

  it('分层 system prompt 正确拼接人格、对话模式、表达记忆与助手个人规则', () => {
    const prompt = buildDiarySystemPrompt({
      persona: builtInDiaryPersonas[1],
      writingRules: {
        ...defaultDiaryWritingRules(),
        styleMemories: ['少用感叹号，喜欢自嘲结尾'],
      },
      personalRules: ['回答简洁'],
      mode: 'dialogue_draft',
    });
    expect(prompt).toContain('嘴毒心软的熟人');
    expect(prompt).toContain('[对话模式任务]');
    expect(prompt).toContain('少用感叹号，喜欢自嘲结尾');
    expect(prompt).toContain('回答简洁');
  });

  it('语感样本优先挑选非纯对话日记，且 dialogueContext 遵守财务隐私和碎片带入', () => {
    let db = saveDiary(emptyDatabase(), {
      date: '2026-11-25',
      content: '今天自己在书桌前待了半天，泡了点热茶，心态还行。',
      moodScore: 4,
      tags: ['独处'],
      mode: 'solo',
    }).db;
    db = saveDiary(db, {
      date: '2026-11-27',
      content: '对话生成的记录也够长了，用来测试排序与降级选择逻辑。',
      moodScore: 3,
      tags: ['对话'],
      mode: 'dialogue',
    }).db;
    db = addDiaryFragment(db, {
      date: day,
      text: '下课出门正好飘雨，闻到桂花味',
      at: `${day}T17:30:00.000Z`,
    }).db;

    const samples = selectStyleSamples(db.diaries ?? [], 3);
    expect(samples).toHaveLength(1);
    expect(samples[0].date).toBe('2026-11-25');

    const ctx = buildDialogueContext({
      date: day,
      snapshot: dailySnapshot(db, day),
      diaries: db.diaries ?? [],
      fragments: (db.rhythm?.diaryFragments ?? []).filter(f => f.date === day),
      question: '今天下课后发生了什么',
      hideMoney: true,
    });
    expect(ctx.text).toContain('下课出门正好飘雨');
    expect(ctx.text).not.toContain('netCents');
    expect(ctx.references.map(r => r.date)).toContain('2026-11-27');

    const reflectReq = diaryRequest(db.diaries![0], db.diaries!, '梳理一下', true, {
      persona: builtInDiaryPersonas[0],
      writingRules: defaultDiaryWritingRules(),
      personalRules: ['不讲大道理'],
    });
    expect(reflectReq.messages[0].content).toContain('静水老友');
    expect(reflectReq.messages[0].content).toContain('不讲大道理');
  });

  it('dialogueDraftRequest、细节捕捉、风格保真成篇与表达记忆提炼均返回有效计费记录', async () => {
    const db = addDiaryFragment(emptyDatabase(), {
      date: day,
      text: '路边买了两块钱烤红薯',
      at: `${day}T18:10:00.000Z`,
    }).db;
    const session = {
      id: 'draft-1',
      date: day,
      personaId: 'witty-pal',
      messages: [
        {
          id: 'm1',
          role: 'user' as const,
          content: '讲完两小时课出来风贼冷，顺手在地铁口买了个烤红薯。',
          at: `${day}T21:00:00.000Z`,
          status: 'complete' as const,
          references: [],
        },
        {
          id: 'm2',
          role: 'assistant' as const,
          content: '那红薯救大命了。当时心里有松一口气吗？',
          at: `${day}T21:00:20.000Z`,
          status: 'complete' as const,
          references: [],
        },
      ],
      capturedNotes: [],
      createdAt: `${day}T21:00:00.000Z`,
      updatedAt: `${day}T21:00:20.000Z`,
    };

    const req = dialogueDraftRequest({
      session,
      snapshot: dailySnapshot(db, day),
      diaries: [],
      fragments: db.rhythm?.diaryFragments ?? [],
      question: '是啊，握手里暖和多了',
      hideMoney: true,
      persona: builtInDiaryPersonas[1],
      writingRules: defaultDiaryWritingRules(),
      personalRules: ['用短句'],
    });
    expect(req.messages[0].content).toContain('嘴毒心软的熟人');
    expect(req.messages[1].content).toContain('烤红薯');

    const usagePayload = { prompt_tokens: 200, completion_tokens: 80 };
    const captureTransport = vi.fn<Transport>().mockResolvedValue({
      usage: usagePayload,
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: '```json\n{"notes":["讲完两小时课出来风贼冷","地铁口买了烤红薯"]}\n```',
          },
        },
      ],
    });
    const captured = await captureDialogueDetails({
      messages: session.messages,
      existingNotes: [],
      config: defaultAiConfig,
      key: 'test-key',
      signal: new AbortController().signal,
      transport: captureTransport,
    });
    expect(captured.notes).toHaveLength(2);
    expect(captured.charge.usage?.input).toBe(200);

    const composeTransport = vi.fn<Transport>().mockResolvedValue({
      usage: usagePayload,
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              content:
                '讲完两小时课出来风贼冷，在地铁口花两块钱买了个烤红薯，握手里一下子暖过来了。',
              moodScore: 4,
              tags: ['授课', '烤红薯'],
              highlights: ['地铁口烤红薯'],
            }),
          },
        },
      ],
    });
    const composed = await composeDiaryFromDialogue({
      date: day,
      snapshot: dailySnapshot(db, day),
      hideMoney: true,
      messages: session.messages,
      capturedNotes: [{ id: 'n1', text: '地铁口买烤红薯', at: `${day}T21:01:00.000Z` }],
      fragments: db.rhythm?.diaryFragments ?? [],
      writingRules: defaultDiaryWritingRules(),
      styleSamples: [],
      personalRules: ['用短句'],
      config: defaultAiConfig,
      key: 'test-key',
      signal: new AbortController().signal,
      transport: composeTransport,
    });
    expect(composed.content).toContain('风贼冷');
    expect(composed.moodScore).toBe(4);
    expect(composed.charge.usage?.output).toBe(80);
    expect(composeTransport.mock.calls[0][0].messages).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'system' })]),
    );

    const extractTransport = vi.fn<Transport>().mockResolvedValue({
      usage: usagePayload,
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({ memories: ['偏好短句口语', '常用生活具体物件收尾'] }),
          },
        },
      ],
    });
    const memories = await extractStyleMemories({
      diaries: [],
      messages: session.messages,
      existingMemories: [],
      config: defaultAiConfig,
      key: 'test-key',
      signal: new AbortController().signal,
      transport: extractTransport,
    });
    expect(memories.memories).toHaveLength(2);

    const summaryTransport = vi.fn<Transport>().mockResolvedValue({
      usage: usagePayload,
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({ summary: '课后买了烤红薯暖手。', keyEvents: ['烤红薯'] }),
          },
        },
      ],
    });
    const entry = saveDiary(db, {
      date: day,
      content: composed.content,
      moodScore: 4,
      tags: ['授课'],
    }).entry;
    const summary = await summarizeDiary(
      entry,
      defaultAiConfig,
      'test-key',
      new AbortController().signal,
      {},
      summaryTransport,
    );
    expect(summary.summary).toContain('烤红薯');
    expect(summary.charge.usage?.input).toBe(200);
  });

  it('白天灵感模式 Prompt 聚焦创意而非日常流水账，并可准确分离提取为 Idea', async () => {
    const req = ideaDraftRequest({
      messages: [],
      question: '突然想到可以给家教学生做一个错题音频本',
      persona: builtInDiaryPersonas[3],
      writingRules: defaultDiaryWritingRules(),
      personalRules: ['直接给重点'],
    });
    expect(req.messages[0].content).toContain('[白天灵感模式任务]');
    expect(req.messages[0].content).toContain('清醒复盘搭子');
    expect(req.messages[1].content).not.toContain('netCents');

    const ideaTransport = vi.fn<Transport>().mockResolvedValue({
      usage: { prompt_tokens: 180, completion_tokens: 95 },
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              title: '家教错题音频本',
              content: '把学生总卡壳的那两步录成 40 秒语音发给他，睡前听一遍就够。',
              tags: ['教学点子', '音频'],
              nextStep: '明晚选一道最典型的函数题试录一条 40 秒测试看看。',
            }),
          },
        },
      ],
    });
    const res = await extractIdeaFromDialogue({
      messages: [
        {
          id: 'u1',
          role: 'user',
          content: '白天散步突然想到，学生老是忘思路，干脆给他录 40 秒语音错题卡得了。',
          at: `${day}T15:20:00.000Z`,
          status: 'complete',
          references: [],
        },
      ],
      writingRules: defaultDiaryWritingRules(),
      personalRules: [],
      config: defaultAiConfig,
      key: 'test-key',
      signal: new AbortController().signal,
      transport: ideaTransport,
    });
    expect(res.title).toBe('家教错题音频本');
    expect(res.tags).toEqual(['教学点子', '音频']);
    expect(res.nextStep).toContain('40 秒');
    expect(res.charge.usage?.output).toBe(95);
  });
});
